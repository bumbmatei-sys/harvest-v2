import "server-only";

import { z } from "zod";
import type { Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { uuidInput } from "../../lib/contact-input";
import { taskInput } from "../../lib/crm-tasks";
import { inspectDealMove } from "../crm-deals";
import { readTaskRelations } from "../crm-tasks";
import { AccessError } from "../permissions";
import { withTenant } from "../tenancy";
import { workFingerprint } from "../jobs/primitives";
import { crmTools, toolArgsHash } from "./crm-tools";

const createTaskTool = crmTools.crm_create_task;
const moveDealTool = crmTools.crm_move_deal;
const proposalInput = z.discriminatedUnion("tool", [
  z.strictObject({ tool: z.literal("crm_create_task"), args: createTaskTool.input }),
  z.strictObject({ tool: z.literal("crm_move_deal"), args: moveDealTool.input }),
]);

type Scope = { db: Database; userId: string; workspaceId: string };

export function parseCrmActionProposal(raw: unknown) {
  const parsed = proposalInput.safeParse(raw);
  if (!parsed.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  return parsed.data;
}

/** Builds a server-owned review summary for the current actor. The result carries no approval. */
export async function previewCrmAction({ db, userId, workspaceId }: Scope, raw: unknown) {
  const proposal = parseCrmActionProposal(raw);
  const binding = {
    argumentsHash: toolArgsHash(proposal.tool, proposal.args),
    requiresHumanConfirmation: true as const,
  };

  if (proposal.tool === "crm_create_task") {
    const { title, priority, dueAt, personId, organizationId, dealId } = proposal.args;
    // The same storage-compatible validator as the task write, so an accepted preview is exactly what would be stored.
    const input = taskInput.safeParse({ title, priority, dueAt });
    if (!input.success) throw new AccessError(400, message("Errors.checkTheTaskDetails"));
    return withTenant(db, userId, uuidInput.parse(workspaceId), createTaskTool.permission, async (tx, tenantId) => {
      const links = await readTaskRelations(tx, tenantId, { contactId: personId, companyId: organizationId, opportunityId: dealId });
      return withReviewHash({
        ...binding,
        action: "crm_create_task" as const,
        workspaceId: tenantId,
        target: { kind: "newOwnTask" as const, links },
        changes: { title: input.data.title, priority: input.data.priority, dueAt: input.data.dueAt?.toISOString() ?? null, status: "open" as const },
        expectedVersion: null,
      });
    });
  }

  const { dealId, stageId, version } = proposal.args;
  const move = await inspectDealMove(db, userId, workspaceId, dealId, { stageId, version });
  return withReviewHash({
    ...binding,
    action: "crm_move_deal" as const,
    workspaceId: move.workspaceId,
    target: { kind: "deal" as const, ...move.deal },
    changes: { fromStage: move.fromStage, toStage: move.toStage, willMove: move.willMove, clearsClosedReason: move.clearsClosedReason },
    expectedVersion: move.expectedVersion,
  });
}

/**
 * Binds the exact summary a person reviews, including labels such as stage and record names. A future
 * confirmation must recompute the preview and compare this hash before accepting a decision, because the
 * argument hash alone stays valid when a stage or record is renamed.
 */
function withReviewHash<T extends Record<string, unknown>>(summary: T) {
  return { ...summary, reviewHash: workFingerprint("ai-review", { summary: summary as never }) };
}
