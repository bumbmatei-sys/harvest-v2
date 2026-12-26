import "server-only";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { roleAllows } from "@/lib/staff-roles";
import { helpEnabled } from "@/server/help";
import { optionalSession } from "@/server/page-session";
import { staffRole } from "@/server/platform/staff";

/** What the three staff Help pages share: Harvest staff only, everyone else gets the neutral 404. The routes check the role and a fresh sign-in again. */
export async function staffHelpPage() {
  if (!helpEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  if (!session) notFound();
  const role = await staffRole(getDb(), session.user.id).catch(() => null);
  if (!role) notFound();
  return { publish: roleAllows(role, "publish") };
}
