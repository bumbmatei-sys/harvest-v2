import { cookies } from "next/headers";
import { LegalGate } from "@/components/legal/legal-gate";
import { shellNavFeatures } from "@/server/nav-features";
import { ministryNavFeatures } from "@/lib/ministry-features";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace, listWorkspaces } from "@/server/workspaces";
import { ministryLogo } from "@/server/ministry-profile";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { getHomeLayout } from "@/server/home-layout";
import { AppShell } from "@/components/app-shell";
import { shellModesEnabled } from "@/server/shell-modes";
import { phoneMenuEnabled } from "@/server/phone-menu";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { shellSettings } from "@/server/shell-settings";
import { assistantPanelCookie, assistantPanelEnabled } from "@/server/assistant-panel";
import { messageCommunities } from "@/server/message-communities";
import { clockLocale } from "@/server/clock-locale";
import { PeopleFeaturesProvider } from "@/components/crm/people-features";
import { MinistryTimeZoneProvider } from "@/components/crm/ministry-time-zone";
import { timeZoneOrDefault } from "@/lib/time-zone";
import { RememberMinistry } from "@/components/remember-ministry";
import { closingForSwitcher, closingScreen } from "@/server/ministry-closing";
import { ClosedScreen } from "@/components/ministry-closing/closed-screen";
import { ClosingMinistriesProvider } from "@/components/ministry-closing/closing-ministries";
import { WelcomeBack } from "@/components/ministry-closing/welcome-back";
import { NoLongerHere } from "@/components/no-longer-here";
export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ tenantId: string }> }) {
  const session = await pageSession(), { tenantId } = await params;
  const cookieStore = await cookies();
  const defaultOpen = cookieStore.get("sidebar_state")?.value !== "false";
  const phoneMenu = phoneMenuEnabled();
  const valid = uuidInput.safeParse(tenantId).success;
  // Independent reads start together (Phase 8 speed); on Cloudflare they can use separate connections instead of waiting in turn.
  const [workspaces, plain, closing, workspace] = await Promise.all([listWorkspaces(getDb(), session.user.id), shellSettings(getDb(), session.user.id),
    closingForSwitcher(getDb(), session.user.id).catch(() => []),
    valid ? getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null]);
  if (!valid) return <ClosingMinistriesProvider value={closing}><AppShell defaultOpen={defaultOpen} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={plain}>{children}</AppShell></ClosingMinistriesProvider>;
  // A closing ministry opens none of its screens: every address shows what it is, and lets the owner keep it.
  const closed = workspace ? null : await closingScreen(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (closed) return <ClosedScreen ministry={closed} hasOtherMinistry={workspaces.length > 0} />;
  if (!workspace) return <ClosingMinistriesProvider value={closing}><AppShell defaultOpen={defaultOpen} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={plain}><NoLongerHere tenantId={tenantId}>{children}</NoLongerHere></AppShell></ClosingMinistriesProvider>;
  // Phone-only reads start together, each failing to its default rather than the page: the dock's Home favorites (null: the ministry type's defaults) and the header mark's
  // logo (the profile image Settings → Branding manages, read as this member; none leaves the pixel wheat). The Inbox dot is a client fetch after hydration.
  const [homeFavorites, ministryLogoUrl, messageTo] = phoneMenu ? await Promise.all([
    getHomeLayout(getDb(), session.user.id, tenantId).then((layout) => layout.favorites, () => null),
    ministryLogo(getDb(), session.user.id, tenantId).catch(() => null),
    messageCommunities(getDb(), session.user.id, tenantId).catch(() => []),
  ]) : [null, null, []];
  const settings = can(workspace.role, "social:connect") ? await shellSettings(getDb(), session.user.id, { socialStaff: true }) : plain;
  return <ClosingMinistriesProvider value={closing}><MinistryTimeZoneProvider timeZone={timeZoneOrDefault(workspace.timeZone)} clockLocale={await clockLocale(session.user.id).catch(() => "en-US")}><PeopleFeaturesProvider organizations={workspace.peopleOrganizations} pipelines={workspace.peoplePipelines}><AppShell defaultOpen={defaultOpen} workspaces={workspaces} selected={tenantId} email={session.user.email} name={session.user.name} brandTheme={workspace.brandTheme} features={[...await shellNavFeatures(), ...ministryNavFeatures(workspace)]} modeSwitcher={shellModesEnabled()} unifiedNav={unifiedNavEnabled()} memoryUser={session.user.id} homeFavorites={homeFavorites} messageCommunities={messageTo} ministryLogo={ministryLogoUrl} phoneMenu={phoneMenu} assistant={assistantPanelEnabled(cookieStore.get(assistantPanelCookie)?.value)} settings={settings}><RememberMinistry tenantId={workspace.tenantId} name={workspace.name} />{children}<LegalGate />{workspace.role === "owner" && <WelcomeBack tenantId={workspace.tenantId} name={workspace.name} />}</AppShell></PeopleFeaturesProvider></MinistryTimeZoneProvider></ClosingMinistriesProvider>;
}
