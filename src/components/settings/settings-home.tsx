/** Derived from Shadcn UI Kit item profile-block11 (premium), registry retrieved 2026-11-28, approved 2026-11-27 and again on the 5 Dec 2026 phone Settings list: the round avatar with the name and email under it; the rows are list-block2 through the shared SettingsList. Restructured 18 Dec 2026 to the founder's settings layout reference (docs/design/settings/settings-reference.html): a profile card with a role pill, the Ministry and Personal views as underline tabs, the groups You, Ministry, Your activity and Support, and a search button. Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { memberInitials } from "@/lib/community-members";
import { useThemeControls } from "@/components/theme-controls";
import { SettingsList, type SettingsListGroup } from "@/components/settings/settings-list";
import { SettingsViewTabs } from "@/components/settings/settings-view-tabs";
import type { SettingsShell } from "@/components/settings/settings-host";
import { sectionsForContext, settingsGroups, type SettingsContext, type SettingsSection, type SettingsSectionId } from "@/lib/settings-sections";

const modeLabels = { light: "day", dark: "night", system: "system" } as const;

/** The grouped rows of one view, shared by the phone home and the desktop list. */
export function useSettingsGroups({ sections, view, shell, onSection }: { sections: readonly SettingsSection[]; view: SettingsContext; shell: SettingsShell; onSection: (section: SettingsSectionId) => void }): SettingsListGroup[] {
  const t = useTranslations("SettingsDialog"), modes = useTranslations("ComponentsAppearancePicker");
  const { hydrated, modePreference } = useThemeControls();
  const hint = (id: SettingsSectionId) => id === "appearance" ? (hydrated ? modes(modeLabels[modePreference]) : undefined) : id === "ministry" ? shell.ministryName : undefined;
  const shown = sectionsForContext(sections, view);
  return settingsGroups.map((group) => ({
    id: group, label: t(`groups.${group}`),
    rows: shown.filter((item) => item.group === group).map((item) => ({ id: item.id, kind: "open" as const, icon: item.icon, label: t(`sectionNames.${item.id}`), value: hint(item.id), onSelect: () => onSection(item.id) })),
  }));
}

/**
 * The Settings pop-up on a phone: the person (avatar, name, ministry or email, role pill), the Ministry and Personal views as underline tabs where the
 * person has a ministry, then a row per section of the open view, grouped You, Ministry, Your activity and Support. Notifications live in their own
 * section now; Sign out, Sign out everywhere and Delete account are in Security and Privacy and data.
 */
export function SettingsHome({ sections, shell, view, onView, onSection, onSearch }: { sections: readonly SettingsSection[]; shell: SettingsShell; view: SettingsContext; onView: (view: SettingsContext) => void; onSection: (section: SettingsSectionId) => void; onSearch: () => void }) {
  const t = useTranslations("SettingsDialog"), roles = useTranslations("ComponentsAppShell");
  const name = shell.name ?? shell.email, hasMinistry = sections.some((item) => item.group === "ministry");
  const groups = useSettingsGroups({ sections, view, shell, onSection });
  const inMinistry = view === "ministry" && hasMinistry;
  return <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-6" data-settings-home="">
    <div className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-soft" data-settings-profile-card="">
      <Avatar className="size-12"><AvatarFallback aria-hidden="true" className="bg-primary/15 text-base font-medium text-primary">{memberInitials(name)}</AvatarFallback></Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-semibold">{name}</p>
        <p className="truncate text-sm text-muted-foreground">{inMinistry ? shell.ministryName : shell.email}</p>
      </div>
      <Badge variant="secondary" data-settings-role="">{inMinistry && shell.role ? roles(`roles.${shell.role as "owner"}`) : t("home.personal")}</Badge>
    </div>
    <div className="flex items-center gap-2">
      {hasMinistry ? <SettingsViewTabs view={view} onView={onView} className="flex-1" /> : <span className="flex-1" />}
      <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t("search.open")} onClick={onSearch} data-settings-search=""><Search aria-hidden="true" className="size-[18px]" /></Button>
    </div>
    <SettingsList groups={groups} />
  </div>;
}
