import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getAccountProfile } from "@/server/account-profile";
import { safeSourcePath } from "@/server/connect-invitations";
import { enabledNavFeatures } from "@/server/nav-features";
import { firstStepPaths } from "@/lib/first-run-paths";
import { personalHomePath } from "@/lib/ministry-landing";
import { FirstRun } from "@/components/onboarding/first-run";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/**
 * Profile setup for a signed-in person who has not finished it (the personal Home sends a new account here, and "Finish setup" a person who skipped): the first-run onboarding
 * resumed at the profile step. Anyone with a finished profile is sent on to the personal welcome.
 */
export default async function Onboarding({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const session = await pageSession("personal"), db = getDb(), source = safeSourcePath((await searchParams).from);
  // Skip or finish lands on the personal welcome, which carries the page the person came from (as the earlier form did).
  const profile = await getAccountProfile(db, session.user.id);
  const home = source === "/resources/start" ? personalHomePath : `${personalHomePath}?from=${encodeURIComponent(source)}`;
  // Only a finished profile is sent on: a pending one with a ministry (the welcome sends it here) sees the profile step, never a redirect back (that loops).
  if (profile.onboarding === "completed") redirect(home);
  return <FirstRun start="profile" email={profile.email} name={profile.name} firstSteps={firstStepPaths(enabledNavFeatures())} home={home} returnTo={source === "/resources/start" ? undefined : home} />;
}
