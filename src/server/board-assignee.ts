import { sql } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";

export const boardWriters = ["owner", "admin", "member"];
/** Who can be given a project's task: someone who can write campaigns in this ministry, as the database policy sees them. */
export async function canBeGiven(tx: Transaction, tenantId: string, assigneeId: string) {
  const rows = await tx.execute<{ role: string | null }>(sql`select public.access_role(m.tenant_id, m.user_id, 'campaigns', m.role_id) as role
    from public.workspace_members m where m.tenant_id = ${tenantId} and m.user_id = ${assigneeId}`);
  return boardWriters.includes(rows.rows[0]?.role ?? "");
}
export async function checkAssignee(tx: Transaction, tenantId: string, assigneeId: string) {
  if (!await canBeGiven(tx, tenantId, assigneeId)) throw new AccessError(400, message("CampaignBoards.assigneeIneligible"));
}
