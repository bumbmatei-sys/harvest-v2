import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { mayStartMinistry } from "@/server/signup-switch";
import { withUser } from "@/server/tenancy";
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
  // Sign-up by invitation: only Harvest's list starts a ministry; everyone else keeps their free account.
  if (!(await withUser(getDb(), session.user.id, mayStartMinistry))) {
    const t = await getTranslations("Errors"), home = await getTranslations("ComponentsAppShell");
    return <main id="main-content" className="flex min-h-dvh items-center justify-center bg-background p-4" data-ministry-by-invitation="">
      <EmptyState illustration="emptyCommunity" headingLevel={1} className="border-0" title={t("newMinistriesAreByInvitationForNow")} action={<Button asChild className="min-h-11"><Link href={path} prefetch={false}>{home("phoneHome")}</Link></Button>} />
    </main>;
  }
  return <main id="main-content" className="min-h-dvh bg-background"><StartMinistryWizard goalPaths={goalPathsByType(enabledNavFeatures())} /></main>;
}
