import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { StaffHelp } from "@/components/help/staff-help";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { roleAllows } from "@/lib/staff-roles";
import { helpEnabled } from "@/server/help";
import { optionalSession } from "@/server/page-session";
import { staffRole } from "@/server/platform/staff";
import { staffMetadata } from "@/server/platform/staff-metadata";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(helpEnabled(), async () => (await getTranslations("StaffHelp"))("title")); }

// "Problems and ideas": Harvest staff only; everyone else gets the neutral 404. The routes check the role and a fresh sign-in again.
export default async function StaffHelpPage() {
  if (!helpEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  if (!session) notFound();
  const role = await staffRole(getDb(), session.user.id).catch(() => null);
  if (!role) notFound();
  const t = await getTranslations("StaffHelp");
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t("role")} openBadge={null}>
    <StaffHelp publish={roleAllows(role, "publish")} />
  </StaffPageFrame>;
}
