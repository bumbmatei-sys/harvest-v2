import { getDb } from "@/db/client";
import { getAccountProfile } from "@/server/account-profile";
import { optionalSession } from "@/server/page-session";
import { redirectToLanding } from "@/server/landing";
import { listWorkspaces } from "@/server/workspaces";
import { getResume } from "@/server/onboarding-resume";
import { ownsMinistry } from "@/lib/ministry-landing";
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
  if (!session) return <FirstRun start="welcome" />;
  const db = getDb(), [profile, ministries, resume] = await Promise.all([getAccountProfile(db, session.user.id), listWorkspaces(db, session.user.id), getResume(db, session.user.id)]);
  const person = { userId: session.user.id, email: profile.email, name: profile.name, image: profile.image };
  // Someone who left the ministry questions halfway goes on with them, from any device.
  if (profile.onboarding !== "pending" && resume && !ownsMinistry(ministries)) return <FirstRun start="ministry" {...person} resume={resume} />;
  if (ministries.length > 0) { await redirectToLanding(); return null; }
  // A finished profile with no ministry: the tab's own unfinished ministry questions resume (a reload), anyone else goes on to their Home.
  return <FirstRun start={profile.onboarding === "pending" ? "profile" : "ministry"} {...person} />;
}
