import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { AppearanceForm } from "@/components/appearance-form";
import { ColorModePicker, ThemePicker } from "@/components/appearance-picker";
import { SettingsSection } from "@/components/settings/settings-section";
export default async function AppearancePage({ params }: { params: Promise<{ tenantId: string }> }) {
  const t = await getTranslations("AppWorkspacesAppearancePage");
  const session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  return <div className="space-y-6">
    <div><h1 className="text-[28px] font-semibold tracking-tight">{t("appearance")}</h1><p className="mt-2 text-sm text-muted-foreground">{t("makeThisWorkspaceFeelLikeYours")}</p></div>
    <SettingsSection id="appearance-mode" title={t("colorMode")} description={t("colorModeDescription")}><ColorModePicker /></SettingsSection>
    <SettingsSection id="appearance-theme" title={t("theme")} description={t("themeDescription")}><ThemePicker /></SettingsSection>
    <SettingsSection id="appearance-ministry" title={t("workspaceTheme")} description={t("workspaceThemeDescription")}><AppearanceForm tenantId={tenantId} current={workspace.brandTheme} writable={can(workspace.role, "settings:write")} /></SettingsSection>
  </div>;
}
