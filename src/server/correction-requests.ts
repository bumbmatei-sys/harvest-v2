import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

const input = z.object({ tenantId: z.uuid(), wrong: z.string().trim().min(1).max(1000), shouldBe: z.string().trim().min(1).max(1000), key: z.uuid() }).strict();

export type CorrectionMinistry = { tenantId: string; name: string };

/** The ministries the signed-in person belongs to and can ask: on its team, or a member of one of its communities (0427). */
export function correctionMinistries(db: Database, userId: string) {
  return withUser(db, userId, async (tx) => (await tx.execute<{ v: CorrectionMinistry[] }>(sql`select public.rights_correction_ministries() as v`)).rows[0].v);
}

/** One correction request to one of those ministries. It lands in its Privacy requests; nothing is emailed. */
export async function sendCorrectionRequest(db: Database, userId: string, raw: unknown) {
  const { tenantId, wrong, shouldBe, key } = input.parse(raw);
  const outcome = await withUser(db, userId, async (tx) => (await tx.execute<{ v: string }>(sql`select public.rights_correction_send(${tenantId}::uuid, ${wrong}, ${shouldBe}, ${key}::uuid) as v`)).rows[0].v);
  if (outcome === "too_many") throw new AccessError(429, message("Errors.correctionsWaiting"));
  if (outcome !== "sent") throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
  return { sent: true as const };
}
