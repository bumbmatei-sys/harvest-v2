import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { StaffDirectoryReports } from "@/components/inquiries/staff-directory-reports";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { ministerDirectoryEnabled } from "@/server/minister-profile";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(ministerDirectoryEnabled(), async () => (await getTranslations("DirectoryReports"))("title"), "admin"); }

// Harvest staff admins only. Everyone else gets the neutral 404 of an unknown page; nothing links here. Off with the ministers directory.
export default async function StaffDirectoryPage() {
  if (!ministerDirectoryEnabled()) notFound();
  await staffPage("/platform/directory", "publish");
  const t = await getTranslations("DirectoryReports");
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t("role")} openBadge={null}>
    <StaffDirectoryReports />
  </StaffPageFrame>;
}
