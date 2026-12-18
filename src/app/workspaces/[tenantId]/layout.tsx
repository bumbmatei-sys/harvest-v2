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
import { unifiedNavEnabled } from "@/server/unified-nav";
import { shellSettings } from "@/server/shell-settings";
import { assistantPanelCookie, assistantPanelEnabled } from "@/server/assistant-panel";
import { RememberMinistry } from "@/components/remember-ministry";
export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const phoneMenu = phoneMenuEnabled();
  const valid = uuidInput.safeParse(tenantId).success;
  // Independent reads start together (Phase 8 speed); on Cloudflare they can use separate connections instead of waiting in turn.
  const [workspaces, plain, workspace] = await Promise.all([listWorkspaces(getDb(), session.user.id), shellSettings(getDb(), session.user.id),
    valid ? getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null]);
  if (!valid) return <AppShell defaultOpen={defaultOpen} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={plain}>{children}</AppShell>;
  if (!workspace) return <AppShell defaultOpen={defaultOpen} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={plain}>{children}</AppShell>;
  const settings = can(workspace.role, "social:connect") ? await shellSettings(getDb(), session.user.id, { socialStaff: true }) : plain;
  return <AppShell defaultOpen={defaultOpen} workspaces={workspaces} selected={tenantId} email={session.user.email} name={session.user.name} brandTheme={workspace.brandTheme} features={enabledNavFeatures()} modeSwitcher={shellModesEnabled()} unifiedNav={unifiedNavEnabled()} memoryUser={session.user.id} phoneMenu={phoneMenu} assistant={assistantPanelEnabled(cookieStore.get(assistantPanelCookie)?.value)} settings={settings}><RememberMinistry tenantId={workspace.tenantId} />{children}</AppShell>;
}
