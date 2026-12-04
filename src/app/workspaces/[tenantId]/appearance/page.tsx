import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { AppearancePanel } from "@/components/appearance-panel";
export default async function AppearancePage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("AppWorkspacesAppearancePage");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  // The Settings pop-up's Appearance section is the main entry (founder request 3 Dec 2026); this page wraps the same panel for direct links.
  return <div className="space-y-6">
    <div><h1 className="text-page-title font-semibold tracking-tight">{t("appearance")}</h1><p className="mt-2 text-sm text-muted-foreground">{t("makeThisWorkspaceFeelLikeYours")}</p></div>
    <AppearancePanel tenantId={tenantId} brandTheme={workspace.brandTheme} role={workspace.role} />
  </div>;
}
