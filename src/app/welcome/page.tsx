import { getDb } from "@/db/client";
import { getAccountProfile } from "@/server/account-profile";
import { enabledNavFeatures } from "@/server/nav-features";
import { optionalSession } from "@/server/page-session";
import { redirectToLanding } from "@/server/landing";
import { listWorkspaces } from "@/server/workspaces";
import { firstStepPaths } from "@/lib/first-run-paths";
import { FirstRun } from "@/components/onboarding/first-run";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/**
 * The first screen for someone new to Harvest (founder's onboarding mockup, 19 Dec 2026): welcome, the tour, email and code, then the profile and the Personal or Ministry path.
 * Only first-run people see it: a signed-in person with a finished or skipped profile, or with any ministry, goes to their normal Home (the landing rule). A signed-in person
 * whose profile is still pending (a closed tab after the code) resumes at the profile step.
 */
export default async function Welcome() {
  const session = await optionalSession();
  const firstSteps = firstStepPaths(enabledNavFeatures());
  if (!session) return <FirstRun start="welcome" firstSteps={firstSteps} />;
  const db = getDb(), [profile, ministries] = await Promise.all([getAccountProfile(db, session.user.id), listWorkspaces(db, session.user.id)]);
  if (profile.onboarding !== "pending" || ministries.length > 0) { await redirectToLanding(); return null; }
  return <FirstRun start="profile" email={profile.email} name={profile.name} firstSteps={firstSteps} />;
}
