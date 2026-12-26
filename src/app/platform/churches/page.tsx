import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { StaffChurchReview } from "@/components/churches/staff-church-review";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(churchDirectoryListingEnabled(), async () => (await getTranslations("ChurchStaff"))("title"), "admin"); }

// Harvest staff admins only, the same rule as the listing routes. Everyone else gets the neutral 404; nothing links here. Off with the directory.
export default async function StaffChurchesPage() {
  if (!churchDirectoryListingEnabled()) notFound();
  await staffPage("/platform/churches", "publish");
  const t = await getTranslations("ChurchStaff");
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t("role")} openBadge={null}><StaffChurchReview /></StaffPageFrame>;
}
