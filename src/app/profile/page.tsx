import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { listWorkspaces } from "@/server/workspaces";
import { closingForSwitcher } from "@/server/ministry-closing";
import { ClosingMinistriesProvider } from "@/components/ministry-closing/closing-ministries";
import { shellSettings } from "@/server/shell-settings";
import { phoneMenuEnabled } from "@/server/phone-menu";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { SettingsLink } from "@/components/settings/settings-link";

/**
 * The old "Your profile" page is gone: its settings are in the Settings pop-up. Someone with a ministry is sent to it there; someone without one has no
 * ministry screen to open it over, so this address keeps only the frame and the way in.
 */
export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ settings?: string }> }) {
  const session = await pageSession(), db = getDb(), { settings: asked } = await searchParams;
  const [workspaces, settings, t, closing] = await Promise.all([listWorkspaces(db, session.user.id), shellSettings(db, session.user.id), getTranslations("SettingsDialog"), closingForSwitcher(db, session.user.id).catch(() => [])]);
  if (workspaces.length > 0) redirect(`/workspaces/${workspaces[0].tenantId}/home?settings=${encodeURIComponent(asked ?? "account")}`);
  return <ClosingMinistriesProvider value={closing}><AppShell defaultOpen={(await cookies()).get("sidebar_state")?.value !== "false"} workspaces={workspaces} email={session.user.email} name={session.user.name} settings={settings} phoneMenu={phoneMenuEnabled()} unifiedNav={unifiedNavEnabled()}>
    <div className="max-w-xl space-y-6"><h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1><Button asChild variant="outline" className="min-h-11"><SettingsLink section="account" href="/profile?settings=account">{t("openSettings")}</SettingsLink></Button></div>
  </AppShell></ClosingMinistriesProvider>;
}
