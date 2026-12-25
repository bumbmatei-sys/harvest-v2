import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { optionalSession } from "@/server/page-session";
import { staffRole } from "@/server/platform/staff";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { StaffPlanReview } from "@/components/bible/staff-plan-review";
import { staffMetadata } from "@/server/platform/staff-metadata";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(bibleScreensEnabled(), async () => (await getTranslations("ReadingPlanStaff"))("title")); }

// Harvest staff only (the platform_staff role of Discover review). Everyone else gets the neutral 404 of an unknown page; nothing links here. Off with the free app's Bible.
export default async function StaffReadingPlansPage() {
  if (!bibleScreensEnabled()) notFound();
  const session = await optionalSession().catch(() => null);
  if (!session) notFound();
  const role = await staffRole(getDb(), session.user.id).catch(() => null);
  if (!role) notFound();
  const t = await getTranslations("ReadingPlanStaff");
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t(`roles.${role}`)} openBadge={null}>
    <StaffPlanReview />
  </StaffPageFrame>;
}
