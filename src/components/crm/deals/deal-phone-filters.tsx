/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-03, approved 2026-12-01 (Harvest Mobile M1, again M7), as in the Discover filter sheet (filter-popover.tsx); the round trigger is button-group15 (free, approved 2026-12-01) through PhoneRoundButton and the stage chips are the shared ChipRow (product-list5, premium, approved 2026-11-27). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { dealSorts, type DealQuery } from "@/lib/crm-deals";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { phoneListSlot } from "@/components/phone-nav/phone-list-head";

type Draft = Pick<DealQuery, "mode" | "q" | "owner" | "stale" | "min" | "max" | "sort">;

/**
 * Pipelines on a phone (Harvest Mobile M4, prototype pipelines()): the stage chips (All, then each stage) with a round filter button at the end. The
 * button opens a bottom sheet with every other option of the desktop toolbar: view (board or list), search, owner, stale only, amount range and the
 * list sort. The choices apply together on Show deals, so the URL (the state) changes once.
 */
export function DealPhoneFilters({ query, stages, members, navigate }: { query: DealQuery; stages: { id: string; name: string }[]; members: { id: string; name: string }[]; navigate: (next: Partial<DealQuery>) => void }) {
  const t = useTranslations("Deals"), id = useId();
  const [open, setOpen] = useState(false), [draft, setDraft] = useState<Draft>(query);
  const set = (next: Partial<Draft>) => setDraft((value) => ({ ...value, ...next }));
  const filtered = !!(query.q || query.owner || query.stale || query.min || query.max);
  const select = "min-h-11 w-full rounded-xl";
  const [sortKey, descending] = [draft.sort.replace(/^-/, ""), draft.sort.startsWith("-")];
  return <div {...phoneListSlot("chips")} className="hidden items-center gap-1 phone-list:flex">
    <ChipRow label={t("filterStage")} labelHidden className="mx-0 min-w-0 flex-1 px-0" chips={[{ id: "", name: t("phoneAllStages") }, ...stages].map((stage) => ({
      id: stage.id || "all", label: stage.name, active: query.stage === stage.id, onSelect: () => navigate({ stage: stage.id }),
    }))} />
    <Sheet open={open} onOpenChange={(next) => { if (next) setDraft(query); setOpen(next); }}>
      <SheetTrigger asChild><PhoneRoundButton label={t("phoneFilters")} data-deal-filters="" data-active={filtered || undefined}><SlidersHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></SheetTrigger>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-[25px]" aria-describedby={undefined} data-deal-filter-sheet="" data-sheet-tall="">
        <SheetHeader><SheetTitle className="text-[17px]">{t("phoneFilters")}</SheetTitle></SheetHeader>
        <form id={id} className="space-y-4 px-4 [&_[data-slot=native-select-wrapper]]:w-full" onSubmit={(event) => { event.preventDefault(); setOpen(false); navigate({ ...draft, q: draft.q.trim(), min: draft.min.trim(), max: draft.max.trim() }); }}>
          <Field><FieldLabel htmlFor={`${id}-mode`}>{t("viewMode")}</FieldLabel>
            <NativeSelect id={`${id}-mode`} className={select} value={draft.mode} onChange={(event) => set({ mode: event.target.value as DealQuery["mode"] })}>
              <NativeSelectOption value="board">{t("boardMode")}</NativeSelectOption><NativeSelectOption value="list">{t("listMode")}</NativeSelectOption>
            </NativeSelect></Field>
          <Field><FieldLabel htmlFor={`${id}-q`}>{t("searchDeals")}</FieldLabel>
            <Input id={`${id}-q`} type="search" className="h-11 rounded-xl text-base" placeholder={t("searchDealsPlaceholder")} maxLength={100} value={draft.q} onChange={(event) => set({ q: event.target.value })} /></Field>
          <Field><FieldLabel htmlFor={`${id}-owner`}>{t("filterOwner")}</FieldLabel>
            <NativeSelect id={`${id}-owner`} className={select} value={draft.owner} onChange={(event) => set({ owner: event.target.value })}>
              <NativeSelectOption value="">{t("anyOwner")}</NativeSelectOption><NativeSelectOption value="none">{t("noOwner")}</NativeSelectOption>
              {members.map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
            </NativeSelect></Field>
          <Field orientation="horizontal" className="min-h-11"><Checkbox id={`${id}-stale`} checked={!!draft.stale} onCheckedChange={(checked) => set({ stale: checked === true ? "1" : "" })} />
            <FieldLabel htmlFor={`${id}-stale`} className="font-normal">{t("staleOnly")}</FieldLabel></Field>
          <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">{t("amountRange")}</legend>
            <div className="grid grid-cols-2 gap-2">
              <Field><FieldLabel htmlFor={`${id}-min`} className="text-xs">{t("minimum")}</FieldLabel><Input id={`${id}-min`} inputMode="decimal" pattern="\d{1,12}(\.\d{1,2})?" className="h-11 rounded-xl text-base" value={draft.min} onChange={(event) => set({ min: event.target.value })} /></Field>
              <Field><FieldLabel htmlFor={`${id}-max`} className="text-xs">{t("maximum")}</FieldLabel><Input id={`${id}-max`} inputMode="decimal" pattern="\d{1,12}(\.\d{1,2})?" className="h-11 rounded-xl text-base" value={draft.max} onChange={(event) => set({ max: event.target.value })} /></Field>
            </div></fieldset>
          {draft.mode === "list" && <Field><FieldLabel htmlFor={`${id}-sort`}>{t("sortBy")}</FieldLabel>
            <NativeSelect id={`${id}-sort`} className={select} value={`${sortKey}:${descending ? "desc" : "asc"}`} onChange={(event) => { const [key, direction] = event.target.value.split(":"); set({ sort: direction === "desc" ? `-${key}` : key! }); }}>
              {dealSorts.flatMap((key) => (["asc", "desc"] as const).map((direction) => <NativeSelectOption key={`${key}:${direction}`} value={`${key}:${direction}`}>{t(`sorts.${key}.${direction}`)}</NativeSelectOption>))}
            </NativeSelect></Field>}
        </form>
        <div className="flex flex-col gap-2 p-4">
          <Button type="submit" form={id} className="h-11 w-full rounded-full">{t("phoneShowDeals")}</Button>
          {filtered && <Button type="button" variant="ghost" className="h-11 w-full rounded-full text-muted-foreground" onClick={() => { setOpen(false); navigate({ q: "", owner: "", stale: "", min: "", max: "" }); }}>{t("clearFilters")}</Button>}
        </div>
      </SheetContent>
    </Sheet>
  </div>;
}
