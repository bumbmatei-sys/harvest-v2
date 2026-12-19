import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getAccountProfile } from "@/server/account-profile";
import { safeSourcePath } from "@/server/connect-invitations";
import { enabledNavFeatures } from "@/server/nav-features";
import { listWorkspaces } from "@/server/workspaces";
import { firstStepPaths } from "@/lib/first-run-paths";
import { personalHomePath } from "@/lib/ministry-landing";
import { FirstRun } from "@/components/onboarding/first-run";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/**
 * Profile setup for a signed-in person who has not finished it (the personal Home sends a new account here, and "Finish setup" a person who skipped): the first-run onboarding
 * resumed at the profile step. Anyone with a finished profile, or with a ministry, is sent on to the free Home.
 */
export default async function Onboarding({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const session = await pageSession("personal"), db = getDb(), source = safeSourcePath((await searchParams).from);
  const [profile, ministries] = await Promise.all([getAccountProfile(db, session.user.id), listWorkspaces(db, session.user.id)]);
  if (profile.onboarding === "completed" || ministries.length > 0) redirect(source === "/resources/start" ? personalHomePath : source);
  return <FirstRun start="profile" email={profile.email} name={profile.name} firstSteps={firstStepPaths(enabledNavFeatures())} home={source === "/resources/start" ? personalHomePath : source} />;
}
