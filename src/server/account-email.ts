import { emailChangeCodeMinutes } from "./auth-otp-hash";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { auditLogs, emailChangeRequests, users } from "../db/schema";
import type { Locale } from "../i18n/locale";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { chargeRateLimit } from "./request-rate-limit";
import { assertFreshSignIn } from "./platform/staff";
import { lockAccount } from "./account-lock";
import { withUser } from "./tenancy";

/**
 * Changing the sign-in address (Settings → Account). A code goes to the NEW address; the person types the address and the code to confirm.
 * Needs a sign-in within the last 15 minutes. The code lives 10 minutes, allows five tries and one send a minute. Confirming moves the account to
 * the new address (verified), ends the person's other sessions and is audited with no address in the log. The old address is then told that the address changed,
 * never which new one was chosen: it is read in the same transaction, used for that one message and stored nowhere, so deleting an account has nothing to clear.
 */
export type EmailChangeDeps = {
  hash: (email: string, code: string) => string; send: (email: string, code: string, locale: Locale) => Promise<void>;
  /** The notice to the address the account had. */
  notify: (email: string, locale: Locale) => Promise<void>;
  /** Runs mail after the response has gone (the route passes it), so an answer takes the same time whether or not anything is sent. */
  later?: (task: () => Promise<void>) => void;
};
/** A message that fails is only logged, under its own name and with no address: the answer is the same either way. */
async function mail(deps: EmailChangeDeps, failure: "email_change_code_mail_failed" | "email_change_notice_mail_failed", task: () => Promise<void>) {
  const quiet = () => task().catch(() => console.error(failure));
  if (deps.later) deps.later(quiet); else await quiet();
}
const DAILY_PER_USER = 5, DAILY_PER_ADDRESS = 3, FRESH_MINUTES = 15, CODE_MINUTES = emailChangeCodeMinutes, COOLDOWN_SECONDS = 60, ATTEMPTS = 5;
const requestInput = z.object({ email: z.string().trim().toLowerCase().max(254).pipe(z.email()) }).strict();
const confirmInput = z.object({ email: requestInput.shape.email, code: z.string().regex(/^\d{6}$/) }).strict();
const invalidCode = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"), { code: "INVALID_CODE" });

export async function requestEmailChange(db: Database, userId: string, signedInAt: Date | string | null | undefined, raw: unknown, deps: EmailChangeDeps, now = new Date()) {
  assertFreshSignIn(signedInAt, now, FRESH_MINUTES);
  const { email } = requestInput.parse(raw);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // Daily caps on top of the one-a-minute cooldown: five requests per person and three per target address, so neither a person nor a stranger's inbox is flooded.
  const day = 24 * 60 * 60_000, sweep = Math.random() < 0.02;
  for (const [prefix, key, max] of [["email-change-user:", userId, DAILY_PER_USER], ["email-change-address:", createHash("sha256").update(email).digest("hex"), DAILY_PER_ADDRESS]] as const) {
    if ((await chargeRateLimit(db, prefix, key, max, day, now.getTime(), sweep)).limited) throw new AccessError(429, message("Errors.emailChangeLimited"));
  }
  const prepared = await withUser(db, userId, async (tx) => {
    // The account row first, the order account deletion takes: it removes the pending request too.
    await lockAccount(tx, userId);
    const [me] = await tx.select({ email: users.email, locale: users.locale }).from(users).where(eq(users.id, userId));
    if (!me) throw new AccessError(404, message("Errors.accountNotFound"));
    if (me.email.toLowerCase() === email) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    const [pending] = await tx.select().from(emailChangeRequests).where(eq(emailChangeRequests.userId, userId)).for("update");
    if (pending && now.getTime() - pending.sentAt.getTime() < COOLDOWN_SECONDS * 1000) throw new AccessError(429, message("Errors.pleaseWaitBeforeRequestingAnotherCode60Seconds"));
    const [other] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
    const values = { codeHash: deps.hash(email, code), attempts: 0, sentAt: now, expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000) };
    await tx.insert(emailChangeRequests).values({ userId, ...values }).onConflictDoUpdate({ target: emailChangeRequests.userId, set: values });
    return { locale: me.locale as Locale | null, taken: Boolean(other) };
  });
  // Same answer in the same time whether or not the address belongs to someone: a taken address simply receives nothing, and the sending (or not) happens
  // after the answer, so neither its duration nor a delivery failure can be used to look addresses up.
  await mail(deps, "email_change_code_mail_failed", async () => { if (!prepared.taken) await deps.send(email, code, prepared.locale ?? "en"); });
  return { sent: true as const, expiresInMinutes: CODE_MINUTES };
}

export async function confirmEmailChange(db: Database, userId: string, signedInAt: Date | string | null | undefined, currentSessionId: string | null, raw: unknown, deps: EmailChangeDeps, now = new Date()) {
  assertFreshSignIn(signedInAt, now, FRESH_MINUTES);
  const { email, code } = confirmInput.parse(raw);
  // A wrong code must keep its attempt count, so the refusal is thrown after the transaction commits, not inside it.
  const result = await withUser(db, userId, async (tx) => {
    await lockAccount(tx, userId);
    const [pending] = await tx.select().from(emailChangeRequests).where(eq(emailChangeRequests.userId, userId)).for("update");
    if (!pending || pending.expiresAt <= now || pending.attempts >= ATTEMPTS) return null;
    const expected = Buffer.from(pending.codeHash, "hex"), given = Buffer.from(deps.hash(email, code), "hex");
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      await tx.update(emailChangeRequests).set({ attempts: pending.attempts + 1 }).where(eq(emailChangeRequests.userId, userId));
      return null;
    }
    const [before] = await tx.select({ email: users.email, locale: users.locale }).from(users).where(eq(users.id, userId)).for("update");
    const [row] = await tx.update(users).set({ email, emailVerified: true, updatedAt: now }).where(eq(users.id, userId)).returning({ id: users.id }).catch((error) => {
      if ((error as { cause?: { code?: string } }).cause?.code === "23505") throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
      throw error;
    });
    if (!row) throw new AccessError(404, message("Errors.accountNotFound"));
    await tx.delete(emailChangeRequests).where(eq(emailChangeRequests.userId, userId));
    if (currentSessionId) await tx.execute(sql`delete from sessions where user_id = ${userId} and id <> ${currentSessionId}`);
    await tx.insert(auditLogs).values({ actorId: userId, action: "account.email_change", targetId: userId, metadata: {} });
    return { email, before };
  });
  if (!result) throw invalidCode();
  await mail(deps, "email_change_notice_mail_failed", () => deps.notify(result.before.email, (result.before.locale as Locale | null) ?? "en"));
  return { email: result.email };
}
