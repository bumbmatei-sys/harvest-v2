/** Derived from Shadcn UI Kit item profile-block11 (premium), registry retrieved 2026-11-28, approved 2026-11-27 and again on the 5 Dec 2026 phone Settings list: the round avatar with the name and email under it; the rows are list-block2 through the shared SettingsList. Restructured 18 Dec 2026 to the founder's settings layout reference (docs/design/settings/settings-reference.html): a profile card with a role pill, the Ministry and Personal views as underline tabs, the groups You, Ministry, Your activity and Support, and a search button. Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import UserAvatar from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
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
export function SettingsHome({ sections, shell, view, onView, onSection }: { sections: readonly SettingsSection[]; shell: SettingsShell; view: SettingsContext; onView: (view: SettingsContext) => void; onSection: (section: SettingsSectionId) => void }) {
  const t = useTranslations("SettingsDialog"), roles = useTranslations("ComponentsAppShell");
  const name = shell.name ?? shell.email, hasMinistry = sections.some((item) => item.group === "ministry");
  const groups = useSettingsGroups({ sections, view, shell, onSection });
  const inMinistry = view === "ministry" && hasMinistry;
  return <div className="st-main mx-auto w-full max-w-md" data-settings-home="">
    <div className="st-identity" data-settings-profile-card="">
      <UserAvatar name={name} className="size-[49px]" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate">{name}</h2>
        <p className="truncate">{inMinistry ? shell.ministryName : shell.email}</p>
      </div>
      <Badge variant="secondary" data-settings-role="">{inMinistry && shell.role ? roles(`roles.${shell.role as "owner"}`) : t("home.personal")}</Badge>
    </div>
    {hasMinistry && <SettingsViewTabs view={view} onView={onView} className="mb-5" />}
    <SettingsList groups={groups} />
  </div>;
}
