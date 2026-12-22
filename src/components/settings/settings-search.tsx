"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { useRootRows } from "@/components/settings/settings-home";
import type { SettingsShell } from "@/components/settings/settings-host";
import type { NavFeature } from "@/lib/navigation";
import { settingsModules } from "@/components/settings/settings-modules";
import { screenAllowed, screensOf, settingsHome, type SettingsSection } from "@/lib/settings-sections";

/** Whether a section matches the typed text: its name or one of its keywords (all lower-cased), every typed word having to appear. */
export function matchesSetting(query: string, name: string, keywords: string) {
  const haystack = `${name} ${keywords}`.toLocaleLowerCase();
  return query.toLocaleLowerCase().split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
}

/** Find any setting: a bottom sheet with a text box and the matching sections (client only, over the same registry as the list). */
export function SettingsSearch({ open, onOpenChange, sections, role, audience, features, phoneShell, onSelect }: { open: boolean; onOpenChange: (open: boolean) => void; sections: readonly SettingsSection[]; role?: string; audience?: string | null; features: readonly NavFeature[]; /** On a phone: the shell behind the root list, so every row of it is found too. */ phoneShell: SettingsShell | null; onSelect: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), [query, setQuery] = useState("");
  // A module is found by the names of its own rows; no second list of words to keep.
  const moduleWords = (screen: string) => settingsModules.find((module) => module.id === screen)?.rows.map(([id]) => t(`moduleRows.${id}`)).join(" ") ?? "";
  // Every section, and each of its screens (which open `section/screen`).
  const entries = sections.flatMap((section) => [
    { key: section.id as string, icon: section.icon, name: t(`sectionNames.${section.id}`), keywords: t(`search.keywords.${section.id}`) },
    ...screensOf(section.id).filter((screen) => screen !== "soon" && screenAllowed(`${section.id}/${screen}`, role, features, audience)).map((screen) => ({ key: `${section.id}/${screen}`, icon: section.icon, name: t(`screens.${section.id}/${screen}`), keywords: `${t(`sectionNames.${section.id}`)} ${section.id === "modules" ? moduleWords(screen) : t(`search.keywords.${section.id}/${screen as "faq"}`)}` })),
  ]);
  const found = entries.filter((entry) => matchesSetting(query, entry.name, entry.keywords));
  const close = () => { onOpenChange(false); setQuery(""); };
  return <Sheet open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setQuery(""); }}>
    <SheetContent side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-xl pb-[calc(1rem+env(safe-area-inset-bottom))]" data-settings-search-sheet="">
      <SheetHeader><SheetTitle>{t("search.title")}</SheetTitle><SheetDescription className="sr-only">{t("search.description")}</SheetDescription></SheetHeader>
      <div className="flex flex-col gap-3 px-4">
        <Input type="search" className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.placeholder")} autoComplete="off" />
        {found.length > 0
          ? <SettingsList groups={[{ id: "results", rows: found.map((entry) => ({ id: `result-${entry.key}`, kind: "open" as const, icon: entry.icon, label: entry.name, onSelect: () => { onSelect(entry.key); close(); } })) }]} />
          : !phoneShell && <p role="status" className="px-1 text-sm text-muted-foreground">{t("search.none")}</p>}
        {phoneShell && <RootResults query={query} sections={sections} shell={phoneShell} names={found.map((entry) => entry.name)} onSelect={onSelect} onDone={close} />}
      </div>
    </SheetContent>
  </Sheet>;
}

/** The root rows the section and screen names miss (links, actions and the ones coming soon), found by the name on the row. */
function RootResults({ query, sections, shell, names, onSelect, onDone }: { query: string; sections: readonly SettingsSection[]; shell: SettingsShell; names: readonly string[]; onSelect: (key: string) => void; onDone: () => void }) {
  const t = useTranslations("SettingsDialog");
  const ministry = useRootRows({ sections, view: "ministry", shell, hints: false }), personal = useRootRows({ sections, view: "personal", shell, hints: false });
  const hasMinistry = sections.some((item) => item.group === "ministry");
  const rows = [...(hasMinistry ? ministry.groups : []), ...personal.groups].flatMap((group) => group.rows)
    .filter((row) => query.trim() !== "" && !names.includes(row.label) && matchesSetting(query, row.label, ""));
  if (rows.length === 0) return names.length === 0 ? <p role="status" className="px-1 text-sm text-muted-foreground">{t("search.none")}</p> : null;
  return <SettingsList groups={[{ id: "rows", rows: rows.map((row): SettingsListRow => {
    const base = { id: `result-row-${row.id}`, icon: row.icon, label: row.label };
    if ("soon" in row) return { ...base, kind: "open", value: t("comingSoon"), onSelect: () => { onSelect(`help/soon/${row.id}`); onDone(); } };
    if ("href" in row) return { ...base, kind: "link", href: row.href };
    // Sign out asks first: it is pressed on the Settings list.
    if ("run" in row) return { ...base, kind: "open", onSelect: () => { onSelect(settingsHome); onDone(); } };
    return { ...base, kind: "open", onSelect: () => { onSelect(row.open); onDone(); } };
  }) }]} />;
}
