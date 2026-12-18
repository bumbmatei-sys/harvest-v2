import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { StartMinistryWizard } from "@/components/start-ministry-wizard";
import { goalPathsByType } from "@/lib/start-ministry-paths";
import { enabledNavFeatures } from "@/server/nav-features";
import { landingFor } from "@/server/landing";
import { requestSession } from "@/server/request-session";
import { lastMinistryCookie } from "@/lib/ministry-landing";
export const dynamic = "force-dynamic";

/**
 * Start a ministry: a full-screen onboarding page with no app shell (founder, 18 Dec 2026); the sidebar appears once the ministry exists and its Home opens.
 * One account owns one ministry, so an account that already owns one goes to its landing page instead (17 Dec 2026).
 */
export default async function StartMinistry() {
  const session = await requestSession();
  if (!session) redirect("/sign-in");
  const { owns, path } = await landingFor(getDb(), session.user.id, (await cookies()).get(lastMinistryCookie)?.value);
  if (owns) redirect(path);
  return <main id="main-content" className="min-h-dvh bg-background"><StartMinistryWizard goalPaths={goalPathsByType(enabledNavFeatures())} /></main>;
}
