import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { discoverGateOpen } from "@/server/discover/gate";
import { StaffReview } from "@/components/discover/staff-review";
import { StaffPageFrame } from "@/components/platform/staff-page-frame";
import { staffMetadata } from "@/server/platform/staff-metadata";
import { staffPage } from "@/server/platform/staff-page";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(discoverGateOpen(), async () => (await getTranslations("DiscoverScreens"))("staff.title")); }

// Harvest staff only. Everyone else (signed out, a member, a revoked reviewer) gets the same neutral 404 as an unknown page, and nothing links here. Hard-off with the rest of Discover.
// A sign-in older than 15 minutes still opens the page; the review routes answer 401 and the screen asks for a new sign-in.
export default async function StaffDiscoverPage() {
  if (!discoverGateOpen()) notFound();
  const { role } = await staffPage("/platform/discover");
  const t = await getTranslations("DiscoverScreens");
  return <StaffPageFrame title={t("staff.title")} skip={t("staff.skip")} role={t("staff.role", { role: t(`staff.roles.${role}`) })} openBadge={null}><StaffReview role={role} /></StaffPageFrame>;
}
