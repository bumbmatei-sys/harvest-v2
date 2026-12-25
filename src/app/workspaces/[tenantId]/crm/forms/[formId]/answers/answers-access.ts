import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { uuidInput } from "@/lib/contact-input";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";

/** Answers are read under the form permission (the same as the answers API); anyone else gets the plain "no access" screen. */
export async function answersAccess(tenantId: string, ...ids: string[]) {
  const session = await pageSession();
  if (![tenantId, ...ids].every((id) => uuidInput.safeParse(id).success)) return null;
  const db = getDb();
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "crm:forms_manage")) return null;
  return { db, userId: session.user.id, workspace };
}
/** A form or an answer that is gone (erased, past its keeping time) is the 404 screen. */
export const orNotFound = <T>(read: Promise<T>) => read.catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) notFound(); throw error; });
