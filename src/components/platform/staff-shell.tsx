import "server-only";
import { getTranslations } from "next-intl/server";
import { StaffSideFrame } from "@/components/platform/staff-side-frame";
import { getDb } from "@/db/client";
import { optionalSession } from "@/server/page-session";
import { gateStaff } from "@/server/platform/require-staff";
import { staffMenu } from "@/server/platform/staff-menu";

/**
 * The staff side menu around the staff pages that have it (each folder's layout renders this). Each entry follows its page's own rule; the menu grants nothing:
 * every page and route checks again, and for anyone who is not staff the page's neutral 404 stands alone.
 */
export async function StaffShell({ children }: { children: React.ReactNode }) {
  const session = await optionalSession().catch(() => null);
  // The page's own gate: without a passed second check there is no menu, and the page sends the person to the check.
  const role = session ? await gateStaff(getDb(), session, "answer").catch(() => null) : null;
  if (!role) return children;
  const t = await getTranslations("StaffHelp"), items = await staffMenu(role);
  return <StaffSideFrame name={t("role")} skip={t("skip")} items={items}>{children}</StaffSideFrame>;
}
