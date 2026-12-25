// The Free plan's public ways in (founder, 25 Dec 2026; docs/decisions/free-plan-public-intake.md, migration 0419). Both functions do nothing unless plan
// enforcement is on (off in production). The counting, the 30 days, the 100 extra people and the owner's notices are the database's.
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
/** Whether the way in behind this public address is closed for now. Ask before showing a form and before taking an answer. */
export async function intakeClosed(db: Database | Transaction, surface: IntakeSurface, key: string, env: Record<string, string | undefined> = process.env) {
  if (!planEnforcementEnabled(env)) return false;
  const { rows: [row] } = await db.execute<{ closed: boolean }>(sql`select public.ministry_intake_closed(${surface}, ${key}) as closed`);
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
  if (await intakeClosed(tx, "ministry", tenantId, env)) await checkCapacity(tx, tenantId, "contacts", 1, env);
  await markPublicIntake(tx, env);
}
