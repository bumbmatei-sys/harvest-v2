"use client";
import { useTranslations } from "next-intl";
import { AppearanceForm } from "@/components/appearance-form";
import { ColorModePicker, ThemePicker } from "@/components/appearance-picker";
import { SettingsSection } from "@/components/settings/settings-section";
import type { BrandTheme } from "@/lib/theme-registry";
import { can } from "@/lib/permissions";

/**
 * Appearance (founder request 3 Dec 2026): Color mode and Theme for the person on this browser, and the ministry theme when a ministry is open.
 * One component for the Settings pop-up's Appearance section (desktop and phone) and the `/appearance` page, so there is no second copy.
 * `stacked` keeps the label above the controls at every width (the pop-up). Owners and admins can change the ministry theme; others see it read-only.
 */
export function AppearancePanel({ tenantId, brandTheme, role, stacked = false }: { tenantId?: string; brandTheme?: BrandTheme; role?: string; stacked?: boolean }) {
  const t = useTranslations("ComponentsAppearancePanel"), level = stacked ? 3 : 2;
  return <div className="space-y-5" data-appearance-panel>
    <SettingsSection id="appearance-mode" title={t("colorMode")} description={t("colorModeDescription")} stacked={stacked} level={level}><ColorModePicker /></SettingsSection>
    <SettingsSection id="appearance-theme" title={t("theme")} description={t("themeDescription")} stacked={stacked} level={level}><ThemePicker threeAcross={stacked} /></SettingsSection>
    {tenantId && brandTheme && <SettingsSection id="appearance-ministry" title={t("workspaceTheme")} description={t("workspaceThemeDescription")} stacked={stacked} level={level}>
      <AppearanceForm tenantId={tenantId} current={brandTheme} writable={can(role ?? "", "settings:write")} />
    </SettingsSection>}
  </div>;
}
