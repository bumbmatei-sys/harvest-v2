import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { optionalSession } from "@/server/page-session";
import { staffRole } from "@/server/platform/staff";
import { StaffChurchReview } from "@/components/churches/staff-church-review";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { roleAllows } from "@/lib/staff-roles";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(churchDirectoryListingEnabled(), async () => (await getTranslations("ChurchStaff"))("title"), "admin"); }

// Harvest staff admins only, the same rule as the listing routes. Everyone else gets the neutral 404; nothing links here. Off with the directory.
export default async function StaffChurchesPage() {
  if (!churchDirectoryListingEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  if (!session) notFound();
  if (!roleAllows(await staffRole(getDb(), session.user.id).catch(() => null), "publish")) notFound();
  const t = await getTranslations("ChurchStaff");
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t("role")} openBadge={null}><StaffChurchReview /></StaffPageFrame>;
}
