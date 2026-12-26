// The Free plan's public ways in (founder, 25 Dec 2026; docs/decisions/free-plan-public-intake.md, migration 0404). Both functions do nothing unless plan
// enforcement is on (off in production). The counting, the 30 days, the 100 extra people and the owner's notices are the database's.
import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { planLimit } from "../lib/plan-catalog";
import { checkCapacity, planEnforcementEnabled } from "./plans";

/** Call in the transaction in which a public way in may add a person: it lets that person start or fill the ministry's extra places. */
export async function markPublicIntake(tx: Transaction, env: Record<string, string | undefined> = process.env) {
  if (!planEnforcementEnabled(env)) return;
  await tx.execute(sql`select set_config('app.plan_intake', ${String(planLimit("free", "contacts"))}, true)`);
}

export type IntakeSurface = "form" | "bio" | "qr" | "code" | "signup" | "ministry";
/** The header a page sends back with its opening mark. */
export const openedHeader = "x-form-opened";
const signature = (secret: Buffer, surface: IntakeSurface, key: string, at: string) => createHmac("sha256", secret).update(`intake-opened:${surface}:${key}:${at}`).digest("hex");

/** When a form was shown open, signed with the surface's own key. Undefined with the switch off: then nothing ever closes. */
export function openingMark(secret: Buffer, surface: IntakeSurface, key: string, at: Date = new Date(), env: Record<string, string | undefined> = process.env) {
  if (!planEnforcementEnabled(env)) return undefined;
  return `${at.getTime()}.${signature(secret, surface, key, String(at.getTime()))}`;
}

/** The time a mark carries, or null when it is not one of ours for this form. */
export function openedAt(secret: Buffer, surface: IntakeSurface, key: string, mark: string | null | undefined) {
  const [at, mac, extra] = (mark ?? "").split(".");
  if (!/^\d{13}$/.test(at ?? "") || !/^[0-9a-f]{64}$/.test(mac ?? "") || extra !== undefined) return null;
  return timingSafeEqual(Buffer.from(mac, "hex"), Buffer.from(signature(secret, surface, key, at), "hex")) ? new Date(Number(at)) : null;
}

/** Whether the way in behind this public address is closed for now. Ask before showing a form and before taking an answer. `opened` lets a form that was
 * shown open be sent for two more hours. */
export async function intakeClosed(db: Database | Transaction, surface: IntakeSurface, key: string, opened: Date | null = null, env: Record<string, string | undefined> = process.env) {
  if (!planEnforcementEnabled(env)) return false;
  const { rows: [row] } = await db.execute<{ closed: boolean }>(sql`select public.ministry_intake_closed(${surface}, ${key}, ${opened?.toISOString() ?? null}::timestamptz) as closed`);
  return row?.closed === true;
}

/** Whether this person's own join must be refused: the Free ministry's communities are at their member limit. */
export async function communityFull(tx: Transaction, slug: string, env: Record<string, string | undefined> = process.env) {
  if (!planEnforcementEnabled(env)) return false;
  const { rows: [row] } = await tx.execute<{ full: boolean }>(sql`select public.ministry_community_full(${slug}, ${Number(planLimit("free", "communityMembers"))}) as full`);
  return row?.full === true;
}

/** People from an ad come in by a public way: during the extra 30 days they count with the others, afterwards they stop at the Free limit. */
export async function admitAdLead(tx: Transaction, tenantId: string, env: Record<string, string | undefined> = process.env) {
  if (await intakeClosed(tx, "ministry", tenantId, null, env)) await checkCapacity(tx, tenantId, "contacts", 1, env);
  await markPublicIntake(tx, env);
}
