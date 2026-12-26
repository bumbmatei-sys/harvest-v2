import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { staffCommunityOpenCount } from "@/server/community-takedown";
import { communitiesEnabled } from "@/server/communities-mode";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { StaffCommunityReview } from "@/components/communities/staff-community-review";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(communitiesEnabled(), async () => (await getTranslations("CommunityTakedown.staff"))("title")); }

// Harvest staff only (the platform_staff role of Discover review). Everyone else gets the neutral 404 of an unknown page; nothing links here. Off with Communities.
export default async function StaffCommunitiesPage() {
  if (!communitiesEnabled()) notFound();
  const { role, user, run } = await staffPage("/platform/communities");
  const t = await getTranslations("CommunityTakedown.staff");
  const open = await run(() => staffCommunityOpenCount(getDb(), user)).catch(() => 0);
  return <StaffPageFrame title={t("title")} skip={t("skip")} role={t(`roles.${role}`)} openBadge={open > 0 ? t("openBadge", { count: open }) : null} openMarker={{ "data-community-open-count": "" }}>
    <StaffCommunityReview role={role} initialOpen={open} />
  </StaffPageFrame>;
}
