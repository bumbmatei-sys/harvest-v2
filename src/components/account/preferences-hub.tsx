/** Reuse only: list-block2 rows and list-block3 switches through the shared SettingsList (approved 2026-12-05), the shared ConfirmDialog (alert-dialog1) behind Sign out everywhere. FA-4, founder approval 11–12 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Bell, BookOpen, CalendarSync, Download, Languages, Mail, Palette, Receipt, ShieldCheck, Trash2, UserRound } from "lucide-react";
import { useThemeControls } from "@/components/theme-controls";
import { useDownloadMyData } from "@/components/download-my-data";
import { useSignOutEverywhere } from "@/components/settings/sign-out-everywhere";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";

const modeLabels = { light: "day", dark: "night", system: "system" } as const;

/**
 * The free app's Preferences (FA-4; prototype personal-account.js `preferences`): one grouped phone list of the settings a personal account already has.
 * Appearance (this browser's colour mode and theme), notifications, response preferences, language (on the profile), Download my data (the export
 * route, at once from the row), then Sign out everywhere and Delete account in red. Nothing here is a new setting.
 */
export function PreferencesHub({ email, language, rights, calendar = false }: { email: string; language: string; /** Response preferences exist (synthetic intake on). */ rights: boolean; /** M20: community events exist, so Calendar sync shows. */ calendar?: boolean }) {
  const t = useTranslations("AccountScreens.preferences"), modes = useTranslations("ComponentsAppearancePicker"), data = useTranslations("YourData");
  const { hydrated, modePreference } = useThemeControls();
  const download = useDownloadMyData(), everywhere = useSignOutEverywhere();
  const settings: SettingsListRow[] = [
    { id: "profile", kind: "link", icon: UserRound, label: t("profile"), href: "/account/profile" },
    { id: "appearance", kind: "link", icon: Palette, label: t("appearance"), value: hydrated ? modes(modeLabels[modePreference]) : undefined, href: "/account/preferences/appearance" },
    { id: "notifications", kind: "link", icon: Bell, label: t("notifications"), href: "/account/notifications" },
    ...(calendar ? [{ id: "calendar", kind: "link", icon: CalendarSync, label: t("calendarSync"), href: "/account/preferences/calendar" } as const] : []),
    ...(rights ? [{ id: "rights", kind: "link", icon: ShieldCheck, label: t("rights"), href: "/connect/rights" } as const] : []),
    { id: "language", kind: "link", icon: Languages, label: t("language"), value: language, href: "/account/profile" },
  ];
  const groups: SettingsListGroup[] = [
    { id: "settings", label: t("groupSettings"), rows: settings },
    // The account sheet holds only the short list; these open from here so nothing is lost.
    { id: "activity", label: t("groupActivity"), rows: [
      { id: "purchases", kind: "link", icon: Receipt, label: t("purchases"), href: "/account/purchases" },
    ] },
    { id: "support", label: t("groupSupport"), rows: [
      { id: "resources", kind: "link", icon: BookOpen, label: t("resources"), href: "/resources/start" },
    ] },
    { id: "data", label: t("groupData"), rows: [
      { id: "download", kind: "open", icon: Download, label: download.busy ? data("preparing") : data("download"), disabled: !download.hydrated || download.busy, onSelect: () => void download.download() },
    ] },
    { id: "account", label: t("groupAccount"), rows: [
      { id: "email", kind: "value", icon: Mail, label: t("email"), value: email },
      everywhere.row,
      { id: "delete", kind: "link", icon: Trash2, label: t("deleteAccount"), href: "/account/delete", destructive: true },
    ] },
  ];
  return <div className="flex flex-col gap-2" data-preferences-hub="">
    <SettingsList groups={groups} />
    {download.done && <p role="status" className="px-1 text-xs text-muted-foreground">{data("downloaded")}</p>}
    {download.error && <p role="alert" className="px-1 text-xs text-destructive">{download.error}</p>}
    {everywhere.dialog}
  </div>;
}
