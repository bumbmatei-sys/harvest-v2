import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { message } from "../../i18n/messages";
import { appOrigin } from "../../lib/site-address";
import { AccessError } from "../permissions";
import { withUser } from "../tenancy";
import { authenticatorLink, matchingStep, newAuthenticatorSecret, newRecoveryCodes, openSecret, recoveryHashes, sealSecret } from "./staff-crypto";
import { staffSession } from "./staff-session";
import { linkHash } from "./team";

// The second check of Harvest staff: a passkey or an authenticator code, with recovery codes. Verifying happens here; the database counts tries,
// uses each proof once, keeps the challenge and marks the session (drizzle/0405). Every call runs for the verified session's own id.
export type StaffIdentity = { userId: string; sessionId: string; email: string };
type Stored = { credentialId: string; publicKey: string; counter: number; transports: AuthenticatorTransport[] };
type State = { passkeys: Stored[]; authenticator: string | null; recoveryLeft: number; passed: boolean; fresh: boolean; signedInFresh: boolean; lockedUntil: string | null };

const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));
const wrong = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"), { code: "WRONG_PROOF" });
const locked = () => new AccessError(429, message("Errors.checkTheSuppliedDetails"), { code: "TOO_MANY_TRIES" });

const needsLink = (error: unknown): boolean => Boolean(error && typeof error === "object" &&
  ((error as { message?: unknown }).message === "setup link required" || needsLink((error as { cause?: unknown }).cause)));
const run = <T>(db: Database, me: StaffIdentity, query: (tx: Transaction) => Promise<T>) => staffSession.run(me.sessionId, () => withUser(db, me.userId, query));
const one = <T>(db: Database, me: StaffIdentity, query: ReturnType<typeof sql>) => run(db, me, async tx => (await tx.execute<{ r: T }>(query)).rows[0]!.r);
const readState = (db: Database, me: StaffIdentity) => one<State>(db, me, sql`select public.platform_check_state() as r`);
/** Domain and origin come from the settings, never from the request. A passkey belongs to this domain: after a move people add a new one. */
const relyingParty = () => ({ origin: appOrigin(), rpID: new URL(appOrigin()).hostname });

export async function secondCheckState(db: Database, me: StaffIdentity) {
  const state = await readState(db, me);
  return { passkey: state.passkeys.length > 0, authenticator: state.authenticator !== null, recoveryLeft: state.recoveryLeft, passed: state.passed, fresh: state.fresh,
    signedInFresh: state.signedInFresh, lockedUntil: state.lockedUntil };
}

const put = (db: Database, me: StaffIdentity, purpose: "setup" | "check", challenge: string) => one(db, me, sql`select public.platform_challenge_put(${purpose}, ${challenge}) as r`);
const take = (db: Database, me: StaffIdentity, purpose: "setup" | "check") => one<string | null>(db, me, sql`select public.platform_challenge_take(${purpose}) as r`);
/** Counts the try in a transaction of its own, before it is looked at, so a failing request cannot take it back. */
async function reserve(db: Database, me: StaffIdentity) {
  if (!(await one<boolean>(db, me, sql`select public.platform_check_reserve() as r`))) throw locked();
}
async function refuse(db: Database, me: StaffIdentity, method: string): Promise<never> {
  await one(db, me, sql`select public.platform_check_failed(${method}) as r`);
  throw wrong();
}
async function enrol(db: Database, me: StaffIdentity, method: "passkey" | "authenticator", value: { credential?: string; publicKey?: string; counter?: number; transports?: string[]; secret?: string; step?: number }, setup?: string) {
  const first = await newRecoveryCodes(me.userId);
  const used = await one<boolean>(db, me, sql`select public.platform_check_enrol(${method}, ${value.credential ?? null}, ${value.publicKey ?? null}, ${value.counter ?? null},
    ${value.transports ? JSON.stringify(value.transports) : null}::jsonb, ${value.secret ?? null}, ${value.step ?? null}, ${sql.raw(`array[${first.hashes.map(h => `'${h}'`).join(",")}]`)}, ${setup ? linkHash(setup) : null}) as r`).catch((error: unknown) => {
    if (needsLink(error)) throw new AccessError(403, message("Errors.checkTheSuppliedDetails"), { code: "SETUP_LINK_REQUIRED" });
    throw error;
  });
  return { recoveryCodes: used ? first.codes : null };
}

async function passkeyOptions(db: Database, me: StaffIdentity, purpose: "setup" | "check") {
  const state = await readState(db, me), { rpID } = relyingParty();
  const known = state.passkeys.map(key => ({ id: key.credentialId, transports: key.transports }));
  const options = purpose === "setup"
    ? await generateRegistrationOptions({ rpName: "Harvest", rpID, userName: me.email, userID: new TextEncoder().encode(me.userId), excludeCredentials: known,
      authenticatorSelection: { userVerification: "required", residentKey: "preferred" } })
    : await generateAuthenticationOptions({ rpID, allowCredentials: known, userVerification: "required" });
  await put(db, me, purpose, options.challenge);
  return { options };
}
async function passkeyAdd(db: Database, me: StaffIdentity, response: RegistrationResponseJSON, setup?: string) {
  const challenge = await take(db, me, "setup"), { origin, rpID } = relyingParty();
  if (!challenge) throw wrong();
  const result = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }).catch(() => null);
  if (!result?.verified) return refuse(db, me, "passkey");
  const { credential } = result.registrationInfo;
  return enrol(db, me, "passkey", { credential: credential.id, publicKey: Buffer.from(credential.publicKey).toString("base64url"), counter: credential.counter, transports: response.response.transports ?? [] }, setup);
}
async function passkeyCheck(db: Database, me: StaffIdentity, response: AuthenticationResponseJSON) {
  const challenge = await take(db, me, "check"), { origin, rpID } = relyingParty();
  const stored = (await readState(db, me)).passkeys.find(key => key.credentialId === response.id);
  if (!challenge || !stored) return refuse(db, me, "passkey");
  const result = await verifyAuthenticationResponse({ response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true,
    credential: { id: stored.credentialId, publicKey: new Uint8Array(Buffer.from(stored.publicKey, "base64url")), counter: stored.counter, transports: stored.transports } }).catch(() => null);
  if (!result?.verified) return refuse(db, me, "passkey");
  if (!(await one<boolean>(db, me, sql`select public.platform_check_pass('passkey', ${stored.credentialId}, ${result.authenticationInfo.newCounter}, null, null) as r`))) return refuse(db, me, "passkey");
  return { passed: true };
}
async function authenticatorStart(db: Database, me: StaffIdentity) {
  const secret = newAuthenticatorSecret();
  await put(db, me, "setup", await sealSecret(secret, me.userId));
  return { secret, link: authenticatorLink(secret, me.email) };
}
async function authenticatorAdd(db: Database, me: StaffIdentity, code: string, setup?: string) {
  await reserve(db, me);
  const sealed = await take(db, me, "setup");
  if (!sealed) throw wrong();
  const step = await matchingStep(await openSecret(sealed, me.userId), code);
  if (step === null) {
    // A mistyped code keeps the same secret, so the app already holding it need not be set up again.
    await put(db, me, "setup", sealed);
    return refuse(db, me, "authenticator");
  }
  return enrol(db, me, "authenticator", { secret: sealed, step }, setup);
}
async function codeCheck(db: Database, me: StaffIdentity, code: string) {
  await reserve(db, me);
  const { authenticator } = await readState(db, me);
  const step = authenticator ? await matchingStep(await openSecret(authenticator, me.userId), code) : null;
  if (step === null || !(await one<boolean>(db, me, sql`select public.platform_check_pass('authenticator', null, null, ${step}, null) as r`))) return refuse(db, me, "authenticator");
  return { passed: true };
}
async function recoveryCheck(db: Database, me: StaffIdentity, code: string) {
  await reserve(db, me);
  for (const hash of await recoveryHashes(me.userId, code))
    if (await one<boolean>(db, me, sql`select public.platform_check_pass('recovery', null, null, null, ${hash}) as r`)) return { passed: true };
  return refuse(db, me, "recovery");
}

const code = z.string().trim().regex(/^\d{6}$/);
const link = z.string().min(20).max(100);
const credential = z.object({ id: z.string().min(1).max(1400), rawId: z.string().min(1).max(1400), type: z.literal("public-key"), response: z.record(z.string(), z.unknown()), clientExtensionResults: z.record(z.string(), z.unknown()), authenticatorAttachment: z.string().optional() });
export const secondCheckInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("passkey-options"), purpose: z.enum(["setup", "check"]) }).strict(),
  z.object({ action: z.literal("passkey-add"), response: credential, setup: link.optional() }).strict(),
  z.object({ action: z.literal("passkey-check"), response: credential }).strict(),
  z.object({ action: z.literal("authenticator-start") }).strict(),
  z.object({ action: z.literal("authenticator-add"), code, setup: link.optional() }).strict(),
  z.object({ action: z.literal("code"), code }).strict(),
  z.object({ action: z.literal("recovery"), code: z.string().trim().min(10).max(20) }).strict(),
]);

export async function secondCheckAction(db: Database, me: StaffIdentity, raw: unknown) {
  const parsed = secondCheckInput.safeParse(raw);
  if (!parsed.success) throw invalid();
  const input = parsed.data;
  switch (input.action) {
    case "passkey-options": return passkeyOptions(db, me, input.purpose);
    case "passkey-add": return passkeyAdd(db, me, input.response as unknown as RegistrationResponseJSON, input.setup);
    case "passkey-check": return passkeyCheck(db, me, input.response as unknown as AuthenticationResponseJSON);
    case "authenticator-start": return authenticatorStart(db, me);
    case "authenticator-add": return authenticatorAdd(db, me, input.code, input.setup);
    case "code": return codeCheck(db, me, input.code);
    case "recovery": return recoveryCheck(db, me, input.code);
  }
}
