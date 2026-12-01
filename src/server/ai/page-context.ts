import "server-only";

import type { Database } from "../../db/client";
import { pageContextSelectionSchema, type PageContextReference } from "../../lib/ai/page-context";
import { loadLiveContact } from "../contacts";
import { getTask } from "../crm-tasks";
import { AccessError } from "../permissions";
import { withTenant } from "../tenancy";

type Scope = { db: Database; userId: string; workspaceId: string };
type Result = { status: "excluded" | "unavailable" } | { status: "available"; reference: PageContextReference };
const unavailable = () => ({ status: "unavailable" } as const);

/** The verified server session supplies the actor and the message's active workspace. */
export async function resolvePageContext({ db, userId, workspaceId }: Scope, selection?: unknown): Promise<Result> {
  if (selection === undefined) return { status: "excluded" };
  const parsed = pageContextSelectionSchema.safeParse(selection);
  if (!parsed.success) return unavailable();
  if (!parsed.data.includePageContext) return { status: "excluded" };
  const { reference } = parsed.data;
  if (reference.workspaceId !== workspaceId.toLowerCase()) return unavailable();

  try {
    if (reference.kind === "person") {
      const row = await withTenant(db, userId, reference.workspaceId, "contacts:read", (tx, tenantId) =>
        loadLiveContact(tx, tenantId, reference.recordId));
      return { status: "available", reference: { kind: "person", workspaceId: row.tenantId, recordId: row.id } };
    }

    const task = await getTask(db, userId, reference.workspaceId, reference.recordId);
    if (task.assigneeUserId !== userId || task.archivedAt) return unavailable();
    return { status: "available", reference: { kind: "myTask", workspaceId: reference.workspaceId, recordId: task.id } };
  } catch (error) {
    if (error instanceof AccessError && (error.status === 401 || error.status === 403 || error.status === 404)) return unavailable();
    throw error;
  }
}
