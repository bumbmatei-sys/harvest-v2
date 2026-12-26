import { notFound, redirect } from "next/navigation";
import { getDb } from "../../db/client";
import type { StaffNeed } from "../../lib/staff-roles";
import { AccessError } from "../permissions";
import { optionalSession } from "../page-session";
import { gateStaff } from "./require-staff";
import { staffSession } from "./staff-session";

/**
 * The gate of a staff page: the neutral 404 for everyone who is not allowed, the check screen for someone who has not passed it in this session, and then
 * the role with `run`, which calls staff functions inside that session.
 */
export async function staffPage(path: `/platform${string}`, need: StaffNeed = "answer") {
  const session = await optionalSession().catch(() => null);
  if (!session) notFound();
  let role;
  try { role = await gateStaff(getDb(), session, need); }
  catch (error) {
    if (error instanceof AccessError && error.status === 401) redirect(`/platform/check?next=${encodeURIComponent(path)}`);
    notFound();
  }
  return { role, user: session.user.id, run: <T>(work: () => Promise<T>) => staffSession.run(session.session.id, work) };
}
