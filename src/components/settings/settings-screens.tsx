"use client";
import { Globe, Mail, Receipt, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { SettingsList } from "@/components/settings/settings-list";
import { screensOf, type SettingsSectionId } from "@/lib/settings-sections";

/** The icon of each screen in a section's list. */
export const screenIcons: Record<string, LucideIcon> = {
  "profile/personal": UserRound, "profile/communities": UsersRound,
  "account/email": Mail, "account/language": Globe, "account/purchases": Receipt,
};

/** A section that has screens opens as a list of them (Settings rework, Dec 2026); each row opens `section/screen`. */
export function SectionScreenList({ section, onOpen }: { section: SettingsSectionId; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog.screens");
  const rows = screensOf(section).map((screen) => {
    const key = `${section}/${screen}`;
    return { id: key, kind: "open" as const, icon: screenIcons[key], label: t(key), onSelect: () => onOpen(key) };
  });
  return <SettingsList groups={[{ id: section, rows }]} className="max-w-xl" />;
}
