import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { requireSocialScreens } from "@/server/social-publish-gate";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { Planner } from "@/components/social/planner";

type Props = { params: Promise<{ tenantId: string }> };

// Harvest Mobile: the phone Publish page (compose prompt and drafts, the prototype's Social Publish). Same gate, role check and data as the Planner; desktop opens the composer.
export default async function PublishPage({ params }: Props) {
  requireSocialScreens();
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace || !can(workspace.role, "social:schedule")) return <AccessState />;
  return <Planner tenantId={tenantId} view="publish" />;
}
