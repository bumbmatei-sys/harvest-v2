/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7), as in phone-account-sheet.tsx; the round trigger is button-group15 (free, approved 2026-12-01) through PhoneRoundButton. Local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import { discoverCategories, discoverSorts } from "@/lib/discover-taxonomy";
import { discoverLanguages, languageName, type DiscoverFilters, type DiscoverSort } from "@/lib/discover-ui";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/**
 * The round filter button of the Discover search row (prototype `filters()`): Price, Category, Language and Sort by, then a full-width Show results pill.
 * A bottom sheet on a phone, the same fields in a popover from 1024px. The choices apply together on Show results, so the page URL (the state) changes once.
 */
export function FilterPopover({ filters, onChange, active = false, openState }: { filters: DiscoverFilters; onChange: (next: DiscoverFilters) => void; /** A filter is on: the button shows a dot. */ active?: boolean;
  /** Opened from elsewhere (the phone's ••• sheet): no button of its own. */ openState?: [boolean, (open: boolean) => void] }) {
  const t = useTranslations("DiscoverScreens"), desktop = useMediaQuery("(min-width: 1024px)");
  const [own, setOwn] = useState(false), [draft, setDraft] = useState(filters);
  const [open, setOpen] = openState ?? [own, setOwn];
  // A sheet opened from outside starts from the current filters.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) { setWasOpen(open); if (open) setDraft(filters); }
  const openChange = (next: boolean) => { if (next) setDraft(filters); setOpen(next); };
  const apply = () => { setOpen(false); onChange(draft); };
  const trigger = <PhoneRoundButton label={t("phone.filterButton")} data-discover-filters="" data-active={active ? "" : undefined}>
    <SlidersHorizontal aria-hidden="true" className="size-[18px]" />
    {active && <span aria-hidden="true" className="absolute top-2 right-2 size-2 rounded-full bg-primary ring-2 ring-background" />}
  </PhoneRoundButton>;
  const fields = <FilterFields draft={draft} setDraft={setDraft} />;
  const done = <Button type="button" size="responsive" className="w-full rounded-full" onClick={apply}>{t("phone.showResults")}</Button>;
  if (desktop && !openState) return <Popover open={open} onOpenChange={openChange}>
    <PopoverTrigger asChild>{trigger}</PopoverTrigger>
    <PopoverContent align="end" role="dialog" aria-labelledby="discover-filter-title" className="w-[min(22rem,calc(100vw-2rem))] space-y-4">
      <p id="discover-filter-title" className="text-sm font-semibold">{t("phone.sheetTitle")}</p>
      {fields}
      {done}
    </PopoverContent>
  </Popover>;
  return <Sheet open={open} onOpenChange={openChange}>
    {!openState && <SheetTrigger asChild>{trigger}</SheetTrigger>}
    <SheetContent side="bottom" className="rounded-t-[25px]" aria-describedby={undefined} data-discover-filter-sheet="">
      <SheetHeader><SheetTitle className="text-[17px]">{t("phone.sheetTitle")}</SheetTitle></SheetHeader>
      <div className="px-4">{fields}</div>
      <div className="p-4 pt-0">{done}</div>
    </SheetContent>
  </Sheet>;
}

function FilterFields({ draft, setDraft }: { draft: DiscoverFilters; setDraft: (next: DiscoverFilters) => void }) {
  const t = useTranslations("DiscoverScreens");
  const select = "min-h-11 w-full rounded-xl lg:min-h-9";
  const price = draft.free === undefined ? "" : draft.free ? "1" : "0";
  return <div className="space-y-4 [&_[data-slot=native-select-wrapper]]:w-full">
    <Field><FieldLabel htmlFor="discover-filter-price">{t("price")}</FieldLabel>
      <NativeSelect id="discover-filter-price" className={select} value={price} onChange={(e) => setDraft({ ...draft, free: e.target.value === "" ? undefined : e.target.value === "1" })}>
        <NativeSelectOption value="">{t("anyPrice")}</NativeSelectOption>
        <NativeSelectOption value="1">{t("free")}</NativeSelectOption>
        <NativeSelectOption value="0">{t("paid")}</NativeSelectOption>
      </NativeSelect></Field>
    <Field><FieldLabel htmlFor="discover-filter-category">{t("category")}</FieldLabel>
      <NativeSelect id="discover-filter-category" className={select} value={draft.category ?? ""} onChange={(e) => setDraft({ ...draft, category: (e.target.value || undefined) as DiscoverFilters["category"] })}>
        <NativeSelectOption value="">{t("allCategories")}</NativeSelectOption>
        {discoverCategories.map((key) => <NativeSelectOption key={key} value={key}>{t(`categories.${key}`)}</NativeSelectOption>)}
      </NativeSelect></Field>
    <Field><FieldLabel htmlFor="discover-filter-language">{t("language")}</FieldLabel>
      <NativeSelect id="discover-filter-language" className={select} value={draft.language ?? ""} onChange={(e) => setDraft({ ...draft, language: e.target.value || undefined })}>
        <NativeSelectOption value="">{t("anyLanguage")}</NativeSelectOption>
        {discoverLanguages.map((code) => <NativeSelectOption key={code} value={code}>{languageName(code)}</NativeSelectOption>)}
      </NativeSelect></Field>
    <Field><FieldLabel htmlFor="discover-filter-sort">{t("sortLabel")}</FieldLabel>
      <NativeSelect id="discover-filter-sort" className={select} value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: e.target.value as DiscoverSort })}>
        {discoverSorts.map((key) => <NativeSelectOption key={key} value={key}>{t(`sorts.${key}`)}</NativeSelectOption>)}
      </NativeSelect></Field>
  </div>;
}
