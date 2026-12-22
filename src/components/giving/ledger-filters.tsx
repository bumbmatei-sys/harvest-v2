/** Derived from Shadcn UI Kit item tables16 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the range calendar of its date popover. The round trigger and the bottom sheet follow sheet6 (free, approved 2026-12-03) as in the Discover FilterPopover. Local changes: docs/ui-sources.md. */
"use client";
import { useCategoryName } from "./use-category-name";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ListFilter, SlidersHorizontal, X } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { useMediaQuery } from "@/hooks/use-media-query";
import { dayDate, type LedgerFilters } from "@/lib/ministry-ledger";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const pad = (value: number) => String(value).padStart(2, "0");
const isoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
type Draft = Pick<LedgerFilters, "from" | "to" | "category" | "campaignId">;

/**
 * The ledger's round filter button: a period (the kit's range calendar), a category and an outreach campaign, applied together with Show results.
 * A bottom sheet on a phone, a popover from 1024px. The type (all, income, expenses) is the tab or pill row, not here.
 */
export function LedgerFilterButton({ filters, categories, campaigns, onChange }: {
  filters: LedgerFilters; categories: readonly string[]; campaigns: readonly { id: string; name: string }[]; onChange: (next: Draft) => void;
}) {
  const t = useTranslations("Ledger"), desktop = useMediaQuery("(min-width: 1024px)");
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<Draft>(filters);
  const openChange = (next: boolean) => { if (next) setDraft({ from: filters.from, to: filters.to, category: filters.category, campaignId: filters.campaignId }); setOpen(next); };
  const apply = () => { setOpen(false); onChange(draft); };
  const active = [filters.from || filters.to, filters.category, filters.campaignId].filter(Boolean).length;
  const label = active ? t("filtersActive", { count: active }) : t("filters");
  // Desktop: the CRM toolbar's square filter button; phone: the round button of the search row (Discover).
  const trigger = desktop
    ? <Button variant="outline" size="icon-responsive" aria-label={label} data-ledger-filters="" data-active={active > 0} className="data-[active=true]:border-primary data-[active=true]:bg-accent"><ListFilter aria-hidden="true" /></Button>
    : <PhoneRoundButton label={label} data-ledger-filters="" className="[[data-unified-phone]_&]:hidden"><SlidersHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>;
  const fields = <FilterFields draft={draft} setDraft={setDraft} categories={categories} campaigns={campaigns} />;
  const done = <div className="flex gap-2">
    <Button type="button" variant="outline" size="responsive" className="flex-1 rounded-full" onClick={() => setDraft({})}>{t("clear")}</Button>
    <Button type="button" size="responsive" className="flex-1 rounded-full" onClick={apply}>{t("showResults")}</Button>
  </div>;
  if (desktop) return <Popover open={open} onOpenChange={openChange}>
    <PopoverTrigger asChild>{trigger}</PopoverTrigger>
    <PopoverContent align="end" role="dialog" aria-labelledby="ledger-filter-title" className="w-auto max-w-[calc(100vw-2rem)] space-y-4">
      <p id="ledger-filter-title" className="text-sm font-semibold">{t("filters")}</p>
      {fields}
      {done}
    </PopoverContent>
  </Popover>;
  return <Sheet open={open} onOpenChange={openChange}>
    <SheetTrigger asChild>{trigger}</SheetTrigger>
    <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-[25px]" aria-describedby={undefined} data-ledger-filter-sheet="">
      <SheetHeader><SheetTitle className="text-[17px]">{t("filters")}</SheetTitle></SheetHeader>
      <div className="px-4">{fields}</div>
      <div className="p-4 pt-0">{done}</div>
    </SheetContent>
  </Sheet>;
}

function FilterFields({ draft, setDraft, categories, campaigns }: { draft: Draft; setDraft: (next: Draft) => void; categories: readonly string[]; campaigns: readonly { id: string; name: string }[] }) {
  const t = useTranslations("Ledger"), f = useTranslations("Fundraising"), categoryName = useCategoryName();
  const range: DateRange | undefined = draft.from ? { from: dayDate(draft.from), to: draft.to ? dayDate(draft.to) : undefined } : undefined;
  const select = "min-h-11 w-full rounded-xl lg:min-h-9";
  return <div className="space-y-4 [&_[data-slot=native-select-wrapper]]:w-full">
    <div className="space-y-2">
      <p className="text-sm font-medium">{t("period")}</p>
      <div className="flex justify-center rounded-xl border">
        <Calendar mode="range" className="bg-transparent" selected={range} defaultMonth={range?.from ?? new Date()}
          onSelect={(next) => setDraft({ ...draft, from: next?.from ? isoDay(next.from) : undefined, to: next?.to ? isoDay(next.to) : next?.from ? isoDay(next.from) : undefined })} />
      </div>
    </div>
    <Field><FieldLabel htmlFor="ledger-filter-category">{t("fields.category")}</FieldLabel>
      <NativeSelect id="ledger-filter-category" className={select} value={draft.category ?? ""} onChange={(e) => setDraft({ ...draft, category: e.target.value || undefined })}>
        <NativeSelectOption value="">{t("allCategories")}</NativeSelectOption>
        {categories.map((value) => <NativeSelectOption key={value} value={value}>{value === "gift" ? t("kinds.gift") : categoryName(value)}</NativeSelectOption>)}
      </NativeSelect></Field>
    {campaigns.length > 0 && <Field><FieldLabel htmlFor="ledger-filter-campaign">{f("fields.campaign")}</FieldLabel>
      <NativeSelect id="ledger-filter-campaign" className={select} value={draft.campaignId ?? ""} onChange={(e) => setDraft({ ...draft, campaignId: e.target.value || undefined })}>
        <NativeSelectOption value="">{t("allCampaigns")}</NativeSelectOption>
        {campaigns.map((campaign) => <NativeSelectOption key={campaign.id} value={campaign.id}>{campaign.name}</NativeSelectOption>)}
      </NativeSelect></Field>}
  </div>;
}

/** The set filters as removable chips under the search (phone `filters` place, desktop toolbar line). */
export function LedgerFilterChips({ filters, campaigns, onRemove }: { filters: LedgerFilters; campaigns: readonly { id: string; name: string }[]; onRemove: (keys: (keyof LedgerFilters)[]) => void }) {
  const t = useTranslations("Ledger"), format = useFormatter(), categoryName = useCategoryName();
  const day = (value: string) => format.dateTime(dayDate(value), { dateStyle: "medium" });
  const chips = [
    filters.from && { id: "period", keys: ["from", "to"] as (keyof LedgerFilters)[], label: filters.to && filters.to !== filters.from ? t("periodRange", { from: day(filters.from), to: day(filters.to) }) : day(filters.from) },
    filters.category && { id: "category", keys: ["category"] as (keyof LedgerFilters)[], label: filters.category === "gift" ? t("kinds.gift") : categoryName(filters.category) },
    filters.campaignId && { id: "campaign", keys: ["campaignId"] as (keyof LedgerFilters)[], label: campaigns.find((campaign) => campaign.id === filters.campaignId)?.name ?? t("campaign") },
  ].filter((chip): chip is { id: string; keys: (keyof LedgerFilters)[]; label: string } => Boolean(chip));
  if (!chips.length) return null;
  return <ul aria-label={t("activeFilters")} className="flex flex-wrap gap-1.5">
    {chips.map((chip) => <li key={chip.id}>
      <Button type="button" variant="outline" size="responsive" className="rounded-full" onClick={() => onRemove(chip.keys)} aria-label={t("removeFilter", { name: chip.label })}>
        {chip.label}<X aria-hidden="true" />
      </Button>
    </li>)}
  </ul>;
}
