import { and, desc, eq, gt, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { sessions } from "../db/schema";
import { deviceName } from "../lib/device-name";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";

/**
 * Settings > Security > Signed-in devices: the person's own live sessions. Only the browser and system in plain words and when each was last
 * used leave the server; never a token or an internet address. Every query is bound to the signed-in person.
 */
export async function listDevices(db: Database, userId: string, currentSessionId: string) {
  const rows = await db.select({ id: sessions.id, userAgent: sessions.userAgent, lastUsed: sessions.updatedAt }).from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date()))).orderBy(desc(sessions.updatedAt)).limit(100);
  return rows.map((row) => ({ id: row.id, current: row.id === currentSessionId, lastUsed: row.lastUsed.toISOString(), ...deviceName(row.userAgent) }));
}

const signOutInput = z.union([z.object({ id: z.string().min(1).max(200) }).strict(), z.object({ others: z.literal(true) }).strict()]);

/** Signs out one other device, or every other one. This device is left to the ordinary Sign out, which also clears its cookie. */
export async function signOutDevices(db: Database, userId: string, currentSessionId: string, raw: unknown) {
  const parsed = signOutInput.safeParse(raw);
  if (!parsed.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  const which = "id" in parsed.data ? eq(sessions.id, parsed.data.id) : undefined;
  await db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, currentSessionId), which));
}
