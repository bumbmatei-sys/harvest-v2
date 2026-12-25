import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { StaffDirectoryReports } from "@/components/inquiries/staff-directory-reports";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { optionalSession } from "@/server/page-session";
import { staffRole } from "@/server/platform/staff";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { roleAllows } from "@/lib/staff-roles";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(ministerDirectoryEnabled(), async () => (await getTranslations("DirectoryReports"))("title"), "admin"); }

// Harvest staff admins only. Everyone else gets the neutral 404 of an unknown page; nothing links here. Off with the ministers directory.
export default async function StaffDirectoryPage() {
  if (!ministerDirectoryEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  if (!session || !roleAllows(await staffRole(getDb(), session.user.id).catch(() => null), "publish")) notFound();
  const t = await getTranslations("DirectoryReports");
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t("role")} openBadge={null}>
    <StaffDirectoryReports />
  </StaffPageFrame>;
}
