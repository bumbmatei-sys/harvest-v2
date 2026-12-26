import { headers } from "next/headers";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { socialDashboardFirst } from "@/server/social/dashboard-first";
import { hasSocialAccounts } from "@/server/social/analytics";
import { requireSocialScreens, socialRouteDeps } from "@/server/social-publish-gate";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { AnalyticsDashboard } from "@/components/social/analytics/analytics-dashboard";
import { SocialDashboardScreen } from "@/components/social/phone/phone-social-dashboard";
import { pageTitle } from "@/lib/page-title";

export async function generateMetadata() { return { title: await pageTitle("socialDashboard") }; }

type Props = { params: Promise<{ tenantId: string }> };

// Harvest Mobile M7b: the phone Social Dashboard (prototype dashboard('Social')). Same gate and role check as Analytics; the latest conversations need
// the inbox permission too. Desktop has no dashboard page and shows Analytics here.
export default async function SocialDashboardPage({ params }: Props) {
  requireSocialScreens();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "social:analytics")) return <AccessState />;
  // A failed check leaves the screen to load and report its own state, as before.
  const noAccounts = await hasSocialAccounts(getDb(), session.user.id, tenantId, socialRouteDeps()).then((found) => !found, () => false);
  const inbox = can(workspace.role, "social:inbox");
  // Phones only: a desktop visit shows Analytics, which loads its own.
  const phone = /Mobi/i.test((await headers()).get("user-agent") ?? "");
  const first = phone && !noAccounts ? await socialDashboardFirst(getDb(), session.user.id, tenantId, socialRouteDeps(), inbox) : null;
  return <SocialDashboardScreen tenantId={tenantId} noAccounts={noAccounts} first={first} inbox={inbox} desktop={<AnalyticsDashboard tenantId={tenantId} />} />;
}
