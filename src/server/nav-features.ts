import "server-only";
import { bibleScreensEnabled } from "./bible-mode";
import { syntheticReferralsEnabled } from "./church-referral-mode";
import { fundraisingEnabled } from "./fundraising";
import { discoverGateOpen } from "./discover/gate";
import { communitiesEnabled } from "./communities-mode";
import { communityLiveEnabled } from "./community-live";
import { freeCatalogEnabled } from "./free-catalog-mode";
import { eventsEnabled } from "./events";
import { bookingScreensOpen } from "./booking/mode";
import { newsletterAutomationsEnabled } from "./newsletter-automations";
import { newsletterEnabled } from "./newsletter";
import { blogEnabled } from "./blog-mode";
import { linkInBioEnabled } from "./link-in-bio-mode";
import { waysToGiveEnabled } from "./ways-to-give-mode";
import { churchDirectoryListingEnabled } from "./church-directory";
import { docsEnabled } from "./docs";
import { ministerDirectoryEnabled } from "./minister-profile";
import { officeScreensEnabled } from "./office-gate";
import { socialScreensEnabled } from "./social-publish-gate";
import { cookies } from "next/headers";
import { adsVisible, type NavFeature } from "../lib/navigation";
import { e2eDiagnosticsOn } from "./e2e-diagnostics";

/** The module switches the navigation registry reads (activation flags, ADR 0013 §11): the ministry shell and pages that resolve the same menus. */
export function enabledNavFeatures(): NavFeature[] {
  return [...(communitiesEnabled() ? ["communities" as const] : []), ...(communityLiveEnabled() ? ["livestream" as const] : []), ...(freeCatalogEnabled() ? ["catalog" as const] : []), ...(bibleScreensEnabled() ? ["readingPlans" as const] : []), ...(eventsEnabled() ? ["events" as const] : []), ...(bookingScreensOpen() ? ["bookings" as const] : []), ...(socialScreensEnabled() ? ["social" as const] : []), ...(socialScreensEnabled() && adsVisible ? ["ads" as const] : []), ...(officeScreensEnabled() ? ["office" as const] : []), ...(newsletterEnabled() ? ["newsletter" as const] : []), ...(newsletterAutomationsEnabled() ? ["newsletterAutomations" as const] : []), ...(docsEnabled() ? ["docs" as const] : []), ...(linkInBioEnabled() ? ["linkInBio" as const] : []), ...(blogEnabled() ? ["blog" as const] : []), ...(waysToGiveEnabled() ? ["giving" as const] : []), ...(fundraisingEnabled() ? ["fundraising" as const] : []), ...(discoverGateOpen() ? ["discover" as const] : []), ...(syntheticReferralsEnabled() ? ["churchReferrals" as const] : []), ...(ministerDirectoryEnabled() ? ["ministers" as const] : []), ...(churchDirectoryListingEnabled() ? ["churchRequests" as const] : [])];
}

/** Whether ads are shown: the switch, or, on the browser-test server only, the cookie the ads specs set so the hidden screens stay covered. */
export async function adsShown() {
  if (!socialScreensEnabled()) return false;
  return adsVisible || (e2eDiagnosticsOn() && (await cookies()).get("harvest-e2e-ads")?.value === "1");
}

/** The switches for a ministry screen: `enabledNavFeatures`, with ads added for a browser test that asked for them. */
export async function shellNavFeatures(): Promise<NavFeature[]> {
  const features = enabledNavFeatures();
  return !features.includes("ads") && await adsShown() ? [...features, "ads"] : features;
}
