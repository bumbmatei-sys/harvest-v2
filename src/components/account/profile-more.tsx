/** Reuse only: list-block2 rows through the shared SettingsList (approved 2026-12-05). FA-4, founder approval 11–12 Dec 2026; no kit code in this file. Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Bookmark, CircleHelp, SlidersHorizontal } from "lucide-react";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";

/**
 * The phone profile's last card (FA-4): Preferences, Saved items and Help. The account menu does not list these screens yet (its rows change with the
 * free navigation PR), so the profile leads to them meanwhile.
 */
export function ProfileMore({ saved }: { /** Discover saves can be read here (the Discover gate is open). */ saved: boolean }) {
  const t = useTranslations("AccountScreens");
  const rows: SettingsListRow[] = [
    { id: "preferences", kind: "link", icon: SlidersHorizontal, label: t("preferences.title"), href: "/account/preferences" },
    ...(saved ? [{ id: "saved", kind: "link", icon: Bookmark, label: t("saved.title"), href: "/account/saved" } as const] : []),
    { id: "help", kind: "link", icon: CircleHelp, label: t("help.title"), href: "/account/help" },
  ];
  return <SettingsList groups={[{ id: "more", label: t("more"), rows }]} />;
}
