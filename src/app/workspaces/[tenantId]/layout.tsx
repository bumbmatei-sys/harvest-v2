import { cookies } from "next/headers";
import { enabledNavFeatures } from "@/server/nav-features";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace, listWorkspaces } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AppShell } from "@/components/app-shell";
import { shellModesEnabled } from "@/server/shell-modes";
import { phoneMenuEnabled } from "@/server/phone-menu";
import { shellSettings } from "@/server/shell-settings";
import { assistantPanelCookie, assistantPanelEnabled } from "@/server/assistant-panel";
export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const phoneMenu = phoneMenuEnabled();
  const workspaces = await listWorkspaces(getDb(), session.user.id);
  const plain = await shellSettings(getDb(), session.user.id);
  if (!uuidInput.safeParse(tenantId).success) return <AppShell defaultOpen={defaultOpen} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={plain}>{children}</AppShell>;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AppShell defaultOpen={defaultOpen} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={plain}>{children}</AppShell>;
  const settings = can(workspace.role, "social:connect") ? await shellSettings(getDb(), session.user.id, { socialStaff: true }) : plain;
  return <AppShell defaultOpen={defaultOpen} workspaces={workspaces} selected={tenantId} email={session.user.email} name={session.user.name} brandTheme={workspace.brandTheme} features={enabledNavFeatures()} modeSwitcher={shellModesEnabled()} phoneMenu={phoneMenu} assistant={assistantPanelEnabled(cookieStore.get(assistantPanelCookie)?.value)} settings={settings}>{children}</AppShell>;
}
