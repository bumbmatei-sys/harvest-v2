"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SettingsList } from "@/components/settings/settings-list";
import { screensOf, type SettingsSection } from "@/lib/settings-sections";

/** Whether a section matches the typed text: its name or one of its keywords (all lower-cased), every typed word having to appear. */
export function matchesSetting(query: string, name: string, keywords: string) {
  const haystack = `${name} ${keywords}`.toLocaleLowerCase();
  return query.toLocaleLowerCase().split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
}

/** Find any setting: a bottom sheet with a text box and the matching sections (client only, over the same registry as the list). */
export function SettingsSearch({ open, onOpenChange, sections, onSelect }: { open: boolean; onOpenChange: (open: boolean) => void; sections: readonly SettingsSection[]; onSelect: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), [query, setQuery] = useState("");
  // A section with screens is searched by its screens (each opens `section/screen`); a section without them by itself.
  const entries = sections.flatMap((section) => screensOf(section.id).length > 0
    ? screensOf(section.id).map((screen) => ({ key: `${section.id}/${screen}`, icon: section.icon, name: t(`screens.${section.id}/${screen}`), keywords: `${t(`sectionNames.${section.id}`)} ${t(`search.keywords.${section.id}/${screen}`)}` }))
    : [{ key: section.id, icon: section.icon, name: t(`sectionNames.${section.id}`), keywords: t(`search.keywords.${section.id}`) }]);
  const found = entries.filter((entry) => matchesSetting(query, entry.name, entry.keywords));
  return <Sheet open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setQuery(""); }}>
    <SheetContent side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-xl pb-[calc(1rem+env(safe-area-inset-bottom))]" data-settings-search-sheet="">
      <SheetHeader><SheetTitle>{t("search.title")}</SheetTitle><SheetDescription className="sr-only">{t("search.description")}</SheetDescription></SheetHeader>
      <div className="flex flex-col gap-3 px-4">
        <Input type="search" className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.placeholder")} autoComplete="off" />
        {found.length > 0
          ? <SettingsList groups={[{ id: "results", rows: found.map((entry) => ({ id: `result-${entry.key}`, kind: "open" as const, icon: entry.icon, label: entry.name, onSelect: () => { onSelect(entry.key); onOpenChange(false); setQuery(""); } })) }]} />
          : <p role="status" className="px-1 text-sm text-muted-foreground">{t("search.none")}</p>}
      </div>
    </SheetContent>
  </Sheet>;
}
