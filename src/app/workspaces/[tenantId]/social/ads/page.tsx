import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { requireSocialScreens } from "@/server/social-publish-gate";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { AdsManager } from "@/components/ads/ads-manager";
import { listAdAccounts } from "@/server/ads/accounts";
import { adsRouteDeps } from "@/server/ads/gate";

type Props = { params: Promise<{ tenantId: string }> };

// Ads manager. 404 before any session work while the non-production gate is closed; owner and admin only (`ads:manage`); every number and action goes through the Ads routes.
export default async function AdsPage({ params }: Props) {
  requireSocialScreens();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "ads:manage")) return <AccessState />;
  // With no ad account a phone draws this page with its own header, so it must be known at the first paint or the header would change under the finger.
  const startsEmpty = await Promise.resolve().then(() => listAdAccounts(getDb(), session.user.id, tenantId, adsRouteDeps())).then((found) => found.accounts.length === 0, () => false);
  return <AdsManager tenantId={tenantId} startsEmpty={startsEmpty} />;
}
