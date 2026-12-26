import "server-only";
import { notFound } from "next/navigation";
import { roleAllows } from "@/lib/staff-roles";
import { helpEnabled } from "@/server/help";
import { staffPage } from "@/server/platform/staff-page";

/** What the three staff Help pages share: the Harvest staff gate (neutral 404, then the second check). The routes and the database ask again. */
export async function staffHelpPage(path: "/platform/help" | "/platform/help/issues" | "/platform/help/news") {
  if (!helpEnabled()) notFound();
  const { role } = await staffPage(path);
  return { publish: roleAllows(role, "publish") };
}
