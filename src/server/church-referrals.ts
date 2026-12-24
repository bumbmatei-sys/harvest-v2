import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { message } from "../i18n/messages";
import { syntheticReferralsEnabled } from "./church-referral-mode";
import { openAuditedReferral, sealReferralDetails, type ReferralEnvelope } from "./connect-decrypt";
import { pgCode } from "./contacts";
import { identifierBinding, identifierHashes, lookupHashes, normalizeIdentifier, sealIdentifier } from "./crm-contact-crypto";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";
import { latestToday } from "../lib/church-referral-ui";

const uuid = z.uuid().transform(value => value.toLowerCase());
const token = z.string().regex(/^[a-f0-9]{64}$/);
const personName = z.string().trim().min(1).max(100);
const churchName = z.string().trim().min(1).max(150);
const contact = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("email"), value: z.string().trim().max(254).toLowerCase().pipe(z.email()).refine(value => value.endsWith("@example.invalid")) }).strict(),
  z.object({ kind: z.literal("phone"), value: z.string().trim().max(40).transform(value => normalizeIdentifier("phone", value))
    .pipe(z.string().regex(/^\+1[2-9][0-9]{2}55501[0-9]{2}$/)) }).strict(),
]);
const payload = z.object({ firstName: personName, contact, note: z.string().trim().min(1).max(1000).optional() }).strict();

export const referralNotice = {
  version: "church-referral-v1",
  locale: "en",
  wording: "I agree that [Sending church] may share my first name, [email or phone] and my note with [Receiving church] so they can contact me.",
  details: "The note is optional. Your referral can be read for up to 90 days. You can withdraw permission at any time using your referral access. Your sending church stays responsible until a liaison accepts.",
} as const;

const evidence = z.object({
  agreed: z.literal(true),
  age16OrOlder: z.literal(true),
  version: z.literal(referralNotice.version),
  locale: z.literal(referralNotice.locale),
  sendingName: churchName,
  receivingName: churchName,
  receivingTenant: uuid,
  fields: z.array(z.enum(["firstName", "email", "phone", "note"])).min(2).max(3),
}).strict();

const consent = z.discriminatedUnion("method", [
  evidence.extend({ method: z.literal("device") }),
  evidence.extend({
    method: z.literal("verbal"),
    inPerson: z.literal(true),
    date: z.iso.date().refine(value => value <= latestToday()),
  }),
]);
const inviteInput = z.object({ receivingTenant: uuid }).strict();
const inviteProof = z.object({ id: uuid, token }).strict();
const subjectProof = z.object({ id: uuid, token: token.optional() }).strict();
const sendInput = z.object({ invite: inviteProof, payload, consent }).strict().superRefine((value, ctx) => {
  const fields = ["firstName", value.payload.contact.kind, ...(value.payload.note ? ["note"] : [])];
  if (JSON.stringify(fields) !== JSON.stringify(value.consent.fields)) {
    ctx.addIssue({ code: "custom", path: ["consent", "fields"], message: "Consent must match the fields shared" });
  }
});
const storedData = z.object({ payload, consent }).strict();
const liaisonInput = z.object({ userIds: z.array(z.string().min(1).max(200)).max(25) }).strict();
const decision = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), version: z.number().int().min(1).max(2_147_483_647), addToCrm: z.boolean().default(false) }).strict(),
  z.object({ action: z.enum(["decline", "withdraw"]), version: z.number().int().min(1).max(2_147_483_647) }).strict(),
  z.object({ action: z.literal("spam") }).strict(),
]);

type Referral = {
  id: string;
  state: "sent" | "accepted" | "declined" | "withdrawn" | "expired";
  version: number;
  sentAt: string;
  expiresAt: string;
  decidedAt: string | null;
  acceptedAt: string | null;
  responsibleTenant: string;
};
/** The other church's current published public name (the name the church network and directory show), or null when it has none published. */
type Named = { counterpartName: string | null };
type Quote = { sendingName: string; receivingName: string; receivingTenant: string; expiresAt: string };
type SealedReferral = Referral & { envelope: ReferralEnvelope; bindingTenant: string };
type Refusal = { error: "conflict" | "consent_changed" | "invalid_liaisons" };
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const conflict = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const proof = (secret: string, label: string, value: unknown) =>
  createHmac("sha256", Buffer.from(secret, "hex")).update(JSON.stringify([label, value])).digest("hex");

export function requireReferrals() {
  if (!syntheticReferralsEnabled()) throw missing();
}

async function query<T extends object>(tx: Transaction, statement: SQL): Promise<T> {
  const { rows: [{ result }] } = await tx.execute<{ result: T | Refusal | null }>(statement);
  if (result === null) throw missing();
  if ("error" in result) throw result.error === "invalid_liaisons" ? invalid() : conflict();
  return result;
}

function run<T>(db: Database, actor: string, action: (tx: Transaction) => Promise<T>) {
  requireReferrals();
  return withUser(db, actor, action);
}

function open(record: SealedReferral) {
  const { envelope, bindingTenant, ...referral } = record;
  return { referral, ...storedData.parse(openAuditedReferral(envelope, bindingTenant, referral.id)) };
}

export function referralLiaisons(db: Database, user: string, workspace: string, raw?: unknown) {
  const tenant = uuid.parse(workspace);
  const input = raw === undefined ? null : liaisonInput.parse(raw).userIds;
  return run(db, user, async tx => ({
    liaisons: await query<{ userId: string; assignedAt: string }[]>(tx, sql`
      select public.church_referral_liaison_settings(${tenant}::uuid, ${input === null ? sql`null::text[]` : textArray(input)}) as result`),
  }));
}

function textArray(values: readonly string[]) {
  return sql`ARRAY[${sql.join(values.map(value => sql`${value}`), sql`, `)}]::text[]`;
}

export function referralDestinations(db: Database, user: string, workspace: string, rawAfter: string | null = null) {
  const tenant = uuid.parse(workspace);
  const after = uuid.nullable().parse(rawAfter);
  return run(db, user, async tx => {
    const rows = await query<{ tenantId: string; name: string }[]>(tx, sql`
      select public.church_referral_destinations(${tenant}::uuid, ${after}::uuid) as result`);
    return { items: rows.slice(0, 50), next: rows.length > 50 ? rows[49].tenantId : null };
  });
}

export function inviteToReferral(db: Database, user: string, workspace: string, raw: unknown) {
  const tenant = uuid.parse(workspace);
  const { receivingTenant } = inviteInput.parse(raw);
  const id = randomUUID();
  const secret = randomBytes(32).toString("hex");
  return run(db, user, async tx => {
    const quote = await query<Quote>(tx, sql`
      select public.church_referral_invite(${tenant}::uuid, ${receivingTenant}::uuid, ${id}::uuid, ${digest(secret)}) as result`);
    return { invite: { id, token: secret }, ...quote, notice: referralNotice };
  });
}

export function quoteReferral(db: Database, user: string, raw: unknown) {
  const invite = inviteProof.parse(raw);
  return run(db, user, async tx => ({
    ...await query<Quote>(tx, sql`select public.church_referral_quote(${invite.id}::uuid, ${digest(invite.token)}) as result`),
    notice: referralNotice,
  }));
}

export function sendReferral(db: Database, user: string, raw: unknown) {
  const input = sendInput.parse(raw);
  const { invite, payload, consent } = input;
  return run(db, user, async tx => {
    const data = { payload, consent };
    const envelope = sealReferralDetails(data, consent.receivingTenant, invite.id);
    const withdrawal = proof(invite.token, "referral-withdrawal", invite.id);
    const referral = await query<Referral>(tx, sql`
      select public.church_referral_send(${invite.id}::uuid, ${digest(invite.token)}, ${proof(invite.token, "referral-request", data)},
        ${digest(withdrawal)}, ${consent.method}, ${consent.sendingName}, ${consent.receivingName}, ${consent.version},
        ${JSON.stringify(envelope)}::jsonb) as result`);
    return { referral, ...(consent.method === "verbal" && { subjectAccess: { id: referral.id, token: withdrawal } }) };
  });
}

const pageCursor = z.object({ before: z.iso.datetime({ offset: true }), id: uuid }).strict();
export function listReferrals(db: Database, user: string, workspace: string, side: "inbox" | "outbox", raw?: unknown) {
  const tenant = uuid.parse(workspace);
  const cursor = raw === undefined ? null : pageCursor.parse(raw);
  return run(db, user, async tx => {
    const rows = await query<(Referral & Named)[]>(tx, sql`
      select public.church_referral_list(${tenant}::uuid, ${side}, ${cursor?.before ?? null}::timestamptz, ${cursor?.id ?? null}::uuid) as result`);
    return { items: rows.slice(0, 50), next: rows.length > 50 ? { before: rows[49].sentAt, id: rows[49].id } : null };
  });
}

export function referralNotices(db: Database, user: string, workspace: string, rawNotice?: unknown) {
  const tenant = uuid.parse(workspace);
  const notice = rawNotice === undefined ? null : uuid.parse(rawNotice);
  return run(db, user, tx => query(tx, sql`select public.church_referral_notifications(${tenant}::uuid, ${notice}::uuid) as result`));
}

export function readReferral(db: Database, user: string, workspace: string, rawId: string) {
  const tenant = uuid.parse(workspace);
  const id = uuid.parse(rawId);
  return run(db, user, async tx => {
    const record = await query<SealedReferral & Named>(tx, sql`
      select public.church_referral_action(${tenant}::uuid, ${id}::uuid, 'read', null, false) as result`);
    const decoded = open(record);
    return { ...decoded.referral, counterpartName: record.counterpartName, sendingName: decoded.consent.sendingName, payload: decoded.payload };
  });
}

async function copyToCrm(tx: Transaction, tenant: string, record: SealedReferral) {
  const { referral, payload, consent } = open(record);
  const identifier = randomUUID();
  const { kind, value } = payload.contact;
  const [envelope, fingerprints, hashes] = await Promise.all([
    sealIdentifier(value, identifierBinding(identifier, kind)),
    lookupHashes(tenant, kind, value),
    identifierHashes(tenant, kind, value),
  ]);
  const { rows: [{ copied }] } = await tx.execute<{ copied: boolean }>(sql`
    select public.church_referral_add_crm(${tenant}::uuid, ${referral.id}::uuid, ${randomUUID()}::uuid, ${identifier}::uuid,
      ${payload.firstName}, ${kind}, ${`Referral from ${consent.sendingName}`}, ${textArray(fingerprints)}, ${hashes.searchHash},
      ${JSON.stringify(envelope)}::jsonb) as copied`);
  if (!copied) throw conflict();
  return referral;
}

export async function decideReferral(db: Database, user: string, workspace: string, rawId: string, raw: unknown) {
  const tenant = uuid.parse(workspace);
  const id = uuid.parse(rawId);
  const input = decision.parse(raw);
  const add = input.action === "accept" && input.addToCrm;
  try {
    return await run(db, user, async tx => {
      const result = await query<Referral | SealedReferral | { reported: true }>(tx, sql`
        select public.church_referral_action(${tenant}::uuid, ${id}::uuid, ${input.action},
          ${"version" in input ? input.version : null}, ${add}) as result`);
      return "envelope" in result ? copyToCrm(tx, tenant, result) : result;
    });
  } catch (error) {
    if (pgCode(error) === "23505") throw conflict();
    throw error;
  }
}

export function referralSubjectRights(db: Database, user: string | null, raw: unknown, withdraw: boolean) {
  requireReferrals();
  const { id, token } = subjectProof.parse(raw);
  if (!user && !token) throw missing();
  const action = async (tx: Transaction) => {
    const result = await query<SealedReferral | Referral>(tx, sql`
      select public.church_referral_subject(${id}::uuid, ${token ? digest(token) : null}, ${withdraw}) as result`);
    return "envelope" in result ? open(result) : result;
  };
  return user ? withUser(db, user, action) : db.transaction(async tx => {
    await tx.execute(sql`select set_config('app.user_id', '', true)`);
    return action(tx);
  });
}

export async function referralSubjectExport(db: Database, user: string) {
  if (!syntheticReferralsEnabled()) return null;
  return run(db, user, async tx => {
    const items: ReturnType<typeof open>[] = [];
    let after: string | null = null;
    // At most five submissions per UTC day and ninety days of readable records.
    for (let page = 0; page < 10; page++) {
      const rows: SealedReferral[] = await query(tx, sql`select public.church_referral_subject_export(${after}::uuid) as result`);
      items.push(...rows.map(open));
      if (rows.length < 50) break;
      after = rows[rows.length - 1].id;
    }
    return items;
  });
}

export function reviewChurchReferrals(db: Database, user: string, raw: unknown) {
  const input = z.discriminatedUnion("action", [
    z.object({ action: z.literal("queue"), after: uuid.nullable() }).strict(),
    z.object({ action: z.literal("pause"), tenant: uuid, paused: z.boolean() }).strict(),
  ]).parse(raw);
  return run(db, user, async tx => {
    if (input.action === "pause") return query(tx, sql`
      select public.platform_church_referral_review(${input.tenant}::uuid, ${input.paused}, null) as result`);
    const rows = await query<{ referralId: string }[]>(tx, sql`
      select public.platform_church_referral_review(null, null, ${input.after}::uuid) as result`);
    return { items: rows.slice(0, 50), next: rows.length > 50 ? rows[49].referralId : null };
  });
}
