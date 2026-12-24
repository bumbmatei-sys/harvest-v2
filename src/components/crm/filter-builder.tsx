"use client";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ListFilter, SlidersHorizontal, X, ChevronRight } from "lucide-react";
import { MAX_FILTERS, MAX_SOURCE_RULES, consentFilterFields, operandsByType, valuelessOperands, validateFilter, type FieldType, type Filter, type FilterField, type Operand, type SourceRule } from "@/lib/crm-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useCrmRequest } from "./request";
import { SourceRuleEditor, useSourceOptions } from "./source-rule-editor";

/** A filterable field with its display label and, for choices, labelled options. */
export type FieldMeta = FilterField & { label: string };

function RelationSearch({ endpoint, value, onChange }: { endpoint: string; value: string; onChange: (id: string, name: string) => void }) {
  const t = useTranslations("Crm");
  const crmRequest = useCrmRequest();
  const [items, setItems] = useState<{ id: string; name: string }[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), ticket = useRef(0);
  useEffect(() => () => { clearTimeout(timer.current); ticket.current++; }, []);
  function search(query: string) {
    const current = ++ticket.current; clearTimeout(timer.current); setLoading(true); setError("");
    timer.current = setTimeout(async () => {
      const result = await crmRequest<{ rows: { id: string; name: string }[] }>(`${endpoint}?${new URLSearchParams(query.trim() ? { q: query.trim() } : {})}`, { method: "GET" });
      if (current !== ticket.current) return;
      setLoading(false);
      if (!result.ok) { setError(result.error); return; }
      setItems(result.data.rows.map((row) => ({ id: row.id, name: row.name })));
    }, query ? 200 : 0);
  }
  return <Command shouldFilter={false} className="rounded-md border">
    <CommandInput placeholder={t("searchRecords")} onValueChange={search} onFocus={() => { if (!items.length) search(""); }} />
    <CommandList className="max-h-48" aria-busy={loading}>
      {error && <p role="alert" className="px-3 py-2 text-xs text-destructive">{error}</p>}
      <CommandEmpty>{loading ? t("searching") : t("noRecordsFound")}</CommandEmpty>
      <CommandGroup>{items.map((item) => <CommandItem key={item.id} value={item.id} data-checked={item.id === value} onSelect={() => onChange(item.id, item.name)}>{item.name}</CommandItem>)}</CommandGroup>
    </CommandList>
  </Command>;
}

/** What the panel opens on: a condition, a source rule, or the field list. */
export type FilterTarget = { kind: "filter" | "source"; index: number } | null;
type FilterBuilderProps = {
  fields: FieldMeta[]; tenantId: string; filters: Filter[]; open: boolean; editing: FilterTarget; relatedNames: Record<string, string>;
  /** HC-06C: source rules, offered only to owners and admins (the server enforces the same). */
  sources: SourceRule[]; sourceAccess: boolean;
  onOpenChange: (open: boolean) => void;
  /** The unified phone's "Sort & filter" sheet rows (sort, Starred only) shown above the "More filters" row that opens this builder as a full-height sheet page. */
  phoneMenu?: React.ReactNode;
  onApply: (filters: Filter[], sources: SourceRule[], names: Record<string, string>) => void;
  chipText: (filter: Filter, names?: Record<string, string>) => string;
  sourceChipText: (rule: SourceRule, names?: Record<string, string>) => string;
};

/** One shared, transactional filter panel. Closing unmounts the draft without changing URL state. */
export function FilterBuilder(props: FilterBuilderProps) {
  const t = useTranslations("Crm");
  const [container, setContainer] = useState<HTMLDivElement | null>(null), [tooltipOpen, setTooltipOpen] = useState(false);
  // The phone list (below lg, phone menu on): the round sliders button of Tasks and the ledger; elsewhere the square toolbar button.
  const phone = !useMediaQuery("(min-width: 1024px)") && Boolean(container?.closest('[data-phone-shell="list"]'));
  const active = props.filters.length + props.sources.length > 0;
  const unified = phone && Boolean(container?.closest("[data-unified-phone]"));
  const [menuOpen, setMenuOpen] = useState(false);
  const session = useFilterSession(props, props.open);
  // The unified phone (founder's People reference): the filter button opens the "Sort & filter" bottom sheet, and "More filters" turns the same sheet into this builder (a full-height page, no popover).
  if (unified) return <div ref={setContainer} className="inline-flex [[data-unified-phone]_&]:hidden"><PhoneSheet open={menuOpen || props.open} onOpenChange={(value) => { setMenuOpen(value); if (!value) props.onOpenChange(false); }}>
    <PhoneSheetTrigger asChild><PhoneRoundButton plain label={t("filters")} data-active={active} data-list-filter=""><SlidersHorizontal aria-hidden="true" /></PhoneRoundButton></PhoneSheetTrigger>
    <PhoneSheetContent title={props.open ? t("filters") : t("sortAndFilter")} closeLabel={t("cancel")} data-sheet-tall={props.open ? "" : undefined} className={props.open ? "px-0 pb-0 [&>div:first-child]:mb-2" : undefined}>
      {props.open ? <div className="flex min-h-0 flex-1 flex-col"><FilterSession {...props} session={session} onOpenChange={(value) => { if (!value) setMenuOpen(false); props.onOpenChange(value); }} /></div>
        : <div className="flex flex-col items-stretch">{props.phoneMenu}<button type="button" className={phoneSheetOption} onClick={() => props.onOpenChange(true)}><ListFilter aria-hidden="true" />{t("moreFiltersRow")}<ChevronRight aria-hidden="true" className="ms-auto !size-[18px] text-muted-foreground" /></button></div>}
    </PhoneSheetContent>
  </PhoneSheet></div>;
  return <div ref={setContainer} className="inline-flex [[data-phone-shell=list][data-unified-phone]_&]:max-lg:hidden"><Popover open={props.open} onOpenChange={props.onOpenChange}>
    {phone
      ? <PopoverTrigger asChild><PhoneRoundButton label={t("filters")} data-active={active}><SlidersHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></PopoverTrigger>
      : <Tooltip open={!props.open && tooltipOpen} onOpenChange={setTooltipOpen}><TooltipTrigger asChild><PopoverTrigger asChild>
        <Button variant="outline" size="icon-responsive" aria-label={t("filters")} data-active={active} className="data-[active=true]:border-primary data-[active=true]:bg-accent"><ListFilter aria-hidden="true" /></Button>
      </PopoverTrigger></TooltipTrigger><TooltipContent container={container}>{t("filters")}</TooltipContent></Tooltip>}
    <PopoverContent aria-label={t("filters")} align="end" collisionPadding={16} className="flex max-h-[min(38rem,var(--radix-popover-content-available-height))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden p-0">
      {props.open && <FilterSession {...props} session={session} />}
    </PopoverContent>
  </Popover></div>;
}

/** The staged draft of the filter panel. Held by FilterBuilder (not by the panel) so the popover and the phone sheet share it across a resize. */
function useFilterSession({ fields, tenantId, filters, sources, sourceAccess, editing, relatedNames }: FilterBuilderProps, open: boolean) {
  const t = useTranslations("Crm"), id = useId();
  const initial = editing?.kind === "filter" ? filters[editing.index] : undefined;
  const [draft, setDraft] = useState(filters), [index, setIndex] = useState<number | null>(editing?.kind === "filter" ? editing.index : null);
  const [draftSources, setDraftSources] = useState(sources);
  // null: not editing a source rule; "new": adding one; a number: editing that staged rule.
  const [sourceAt, setSourceAt] = useState<number | "new" | null>(editing?.kind === "source" ? editing.index : null);
  const sourceChoices = useSourceOptions(tenantId, sourceAccess && sourceAt !== null);
  const [field, setField] = useState<FieldMeta | null>(() => fields.find((item) => item.key === initial?.field) ?? null);
  const [op, setOp] = useState<Operand>(initial?.op ?? "contains"), [text, setText] = useState(typeof initial?.value === "string" ? initial.value : "");
  const [choices, setChoices] = useState<string[]>(Array.isArray(initial?.value) ? initial.value : initial?.value ? initial.value.split(",") : []);
  const [names, setNames] = useState<Record<string, string>>({}), [relatedName, setRelatedName] = useState(typeof initial?.value === "string" ? relatedNames[initial.value] ?? "" : ""), [error, setError] = useState("");
  // The draft lives here, in the builder, so switching between the popover and the phone sheet (a resize while it is open) keeps what was staged; it starts again from the URL state each time the panel opens.
  // The source rule being typed survives the same switch; a different rule (another source place) starts fresh.
  const [sourceDraft, setSourceDraft] = useState<SourceRule | null>(null), [draftFor, setDraftFor] = useState(sourceAt);
  if (draftFor !== sourceAt) { setDraftFor(sourceAt); setSourceDraft(null); }
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const first = editing?.kind === "filter" ? filters[editing.index] : undefined;
      setDraft(filters); setIndex(editing?.kind === "filter" ? editing.index : null); setDraftSources(sources); setSourceAt(editing?.kind === "source" ? editing.index : null);
      setField(fields.find((item) => item.key === first?.field) ?? null); setOp(first?.op ?? "contains"); setText(typeof first?.value === "string" ? first.value : "");
      setChoices(Array.isArray(first?.value) ? first.value : first?.value ? first.value.split(",") : []);
      setNames({}); setRelatedName(typeof first?.value === "string" ? relatedNames[first.value] ?? "" : ""); setError(""); setSourceDraft(null);
    }
  }
  function pick(next: FieldMeta) { setField(next); setOp(operandsByType[next.type][0]); setText(""); setChoices([]); setRelatedName(""); setError(""); }
  function edit(at: number) {
    const filter = draft[at];
    setIndex(at); setField(fields.find((item) => item.key === filter.field) ?? null); setOp(filter.op);
    setText(typeof filter.value === "string" ? filter.value : "");
    setChoices(Array.isArray(filter.value) ? filter.value : filter.value ? filter.value.split(",") : []);
    setRelatedName(typeof filter.value === "string" ? names[filter.value] ?? relatedNames[filter.value] ?? "" : ""); setError("");
  }
  function candidate() {
    if (!field) return draft;
    const value = valuelessOperands.includes(op) ? null : field.type === "select" || field.type === "multi_select" ? choices.join(",") : text;
    const filter = validateFilter({ field: field.key, op, value }, fields);
    if (!filter) { setError(t("completeTheFilter")); return null; }
    if (index === null && draft.length >= MAX_FILTERS) { setError(t("filterLimit", { max: MAX_FILTERS })); return null; }
    return index === null ? [...draft, filter] : draft.map((item, at) => at === index ? filter : item);
  }
  function stage() {
    const next = candidate(); if (!next) return;
    setDraft(next); setField(null); setIndex(null); setError("");
  }
  function stageSource(rule: SourceRule, picked: Record<string, string>) {
    if (sourceAt === "new" && draftSources.length >= MAX_SOURCE_RULES) return t("sourceFilters.limit", { max: MAX_SOURCE_RULES });
    setDraftSources((list) => sourceAt === "new" || sourceAt === null ? [...list, rule] : list.map((item, at) => at === sourceAt ? rule : item));
    setNames((current) => ({ ...current, ...picked })); setSourceAt(null); setError("");
    return null;
  }
  const total = draft.length + draftSources.length;
  const groups = [
    { label: t("contactDetails"), fields: fields.filter((item) => item.builtin && !consentFilterFields.includes(item.key)) },
    { label: t("contactPermissions"), fields: fields.filter((item) => consentFilterFields.includes(item.key)) },
    { label: t("customFields"), fields: fields.filter((item) => !item.builtin) },
  ];
  const inputType: Partial<Record<FieldType, string>> = { number: "number", date: "date" };
  return { t, id, draft, setDraft, index, setIndex, draftSources, setDraftSources, sourceAt, setSourceAt, sourceChoices, field, setField, op, setOp, text, setText, choices, setChoices, names, setNames, sourceDraft, setSourceDraft, relatedName, setRelatedName, error, setError, pick, edit, candidate, stage, stageSource, total, groups, inputType };
}

function FilterSession({ session, fields, tenantId, sourceAccess, relatedNames, onOpenChange, onApply, chipText, sourceChipText }: FilterBuilderProps & { session: ReturnType<typeof useFilterSession> }) {
  const { t, id, draft, setDraft, index, setIndex, draftSources, setDraftSources, sourceAt, setSourceAt, sourceChoices, field, setField, op, setOp, text, setText, choices, setChoices, names, setNames, sourceDraft, setSourceDraft, relatedName, setRelatedName, error, setError, pick, edit, candidate, stage, stageSource, total, groups, inputType } = session;
  function apply() {
    // A source rule still being edited is staged by its own form; Apply keeps what is staged.
    const next = sourceAt === null ? candidate() : draft; if (!next) return;
    if (next.some((filter) => !validateFilter(filter, fields))) { setError(t("completeTheFilter")); return; }
    onApply(next, draftSources, names); onOpenChange(false);
  }
  return <>
    <div className="flex items-center justify-between border-b px-4 py-3"><h2 className="text-sm font-semibold">{t("filters")}</h2><Badge variant="secondary" className="tabular-nums">{t("filterCount", { count: total })}</Badge></div>
    <div className="min-h-0 overflow-y-auto">
      {draft.length > 0 && <ul aria-label={t("draftFilters")} className="space-y-1 border-b p-2">{draft.map((filter, at) => {
        const label = chipText(filter, names);
        return <li key={at} className="flex items-center gap-1 rounded-md bg-muted/50">
          <Button variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 justify-start whitespace-normal px-2 py-2 text-left text-xs font-normal lg:min-h-9" aria-label={t("editFilter", { filter: label })} onClick={() => edit(at)}>{label}</Button>
          <Button variant="ghost" size="icon-responsive" aria-label={t("removeFilter", { filter: label })} onClick={() => { setDraft(draft.filter((_, item) => item !== at)); setField(null); setIndex(null); setError(""); }}><X aria-hidden="true" /></Button>
        </li>;
      })}</ul>}
      {draftSources.length > 0 && <ul aria-label={t("sourceFilters.group")} className="space-y-1 border-b p-2">{draftSources.map((rule, at) => {
        const label = sourceChipText(rule, names);
        return <li key={at} className="flex items-center gap-1 rounded-md bg-muted/50">
          <Button variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 justify-start whitespace-normal px-2 py-2 text-left text-xs font-normal lg:min-h-9" aria-label={t("sourceFilters.editRule", { rule: label })} onClick={() => { setField(null); setIndex(null); setSourceAt(at); setError(""); }}>{label}</Button>
          <Button variant="ghost" size="icon-responsive" aria-label={t("sourceFilters.removeRule", { rule: label })} onClick={() => { setDraftSources(draftSources.filter((_, item) => item !== at)); setSourceAt(null); setError(""); }}><X aria-hidden="true" /></Button>
        </li>;
      })}</ul>}
      {sourceAt !== null ? <SourceRuleEditor key={String(sourceAt)} resume={sourceDraft} onChange={setSourceDraft} initial={sourceAt === "new" ? undefined : draftSources[sourceAt]} options={sourceChoices.options} error={sourceChoices.error} onRetry={sourceChoices.retry}
        names={{ ...relatedNames, ...names }} submitLabel={t(sourceAt === "new" ? "sourceFilters.addRule" : "sourceFilters.updateRule")} onBack={() => { setSourceAt(null); setError(""); }} onStage={stageSource} />
      : !field ? <Command label={t("filterBy")}>
        <CommandInput aria-label={t("searchFields")} placeholder={t("searchFields")} />
        <CommandList className="max-h-60"><CommandEmpty>{t("noFieldsFound")}</CommandEmpty>
          {groups.filter((group) => group.fields.length > 0).map((group) => <CommandGroup key={group.label} heading={group.label}>{group.fields.map((item) => <CommandItem className="min-h-11 gap-3 lg:min-h-9" key={item.key} value={`${item.label} ${item.key}`} disabled={draft.length >= MAX_FILTERS} onSelect={() => pick(item)}>
            <span className="min-w-0 flex-1 truncate">{item.label}</span><span className="text-xs text-muted-foreground">{t(`fieldTypes.${item.type}`)}</span>
          </CommandItem>)}</CommandGroup>)}
          {sourceAccess && <CommandGroup heading={t("sourceFilters.group")}><CommandItem className="min-h-11 gap-3 lg:min-h-9" value={`${t("sourceFilters.rule")} source`} disabled={draftSources.length >= MAX_SOURCE_RULES} onSelect={() => { setSourceAt("new"); setError(""); }}>
            <span className="min-w-0 flex-1 truncate">{t("sourceFilters.rule")}</span><span className="text-xs text-muted-foreground">{t("sourceFilters.ruleType")}</span>
          </CommandItem></CommandGroup>}
        </CommandList>
      </Command> : <form className="space-y-3 p-3" onSubmit={(event) => { event.preventDefault(); apply(); }}>
        <div className="flex items-center gap-1.5"><Button type="button" variant="ghost" size="icon-responsive" aria-label={t("chooseAnotherField")} onClick={() => { setField(null); setIndex(null); setError(""); }}><ArrowLeft aria-hidden="true" /></Button><p className="truncate text-sm font-medium">{field.label}</p></div>
        <Field className="gap-1.5"><FieldLabel htmlFor={`${id}-operand`} className="text-xs">{t("condition")}</FieldLabel>
          <NativeSelect id={`${id}-operand`} value={op} onChange={(event) => setOp(event.target.value as Operand)} className="h-11 w-full lg:h-9">
            {operandsByType[field.type].map((item) => <NativeSelectOption key={item} value={item}>{t(`operands.${item}`)}</NativeSelectOption>)}
          </NativeSelect></Field>
        {!valuelessOperands.includes(op) && (field.type === "select" || field.type === "multi_select" ? <fieldset className="space-y-1.5"><legend className="mb-1.5 text-xs font-medium">{t("values")}</legend>
          <div className="max-h-48 space-y-1 overflow-y-auto">{(field.options ?? []).map((option) => <Label key={option.value} className="flex min-h-11 items-center gap-2 rounded-md px-2 py-1 text-sm font-normal hover:bg-muted lg:min-h-9">
            <Checkbox checked={choices.includes(option.value)} onCheckedChange={(checked) => setChoices((list) => checked ? [...list, option.value] : list.filter((value) => value !== option.value))} />{option.label}</Label>)}</div>
        </fieldset> : field.type === "boolean" ? <Field className="gap-1.5"><FieldLabel htmlFor={`${id}-value`} className="text-xs">{t("value")}</FieldLabel>
          <NativeSelect id={`${id}-value`} value={text} onChange={(event) => setText(event.target.value)} className="h-11 w-full lg:h-9"><NativeSelectOption value="">{t("chooseValue")}</NativeSelectOption><NativeSelectOption value="true">{t("yes")}</NativeSelectOption><NativeSelectOption value="false">{t("no")}</NativeSelectOption></NativeSelect>
        </Field> : field.type === "relation" ? <div className="space-y-1.5"><p className="text-xs font-medium">{t("value")}{relatedName && <span className="ml-1 font-normal text-muted-foreground">{t("selectedValue", { value: relatedName })}</span>}</p>
          <RelationSearch endpoint={`/api/workspaces/${tenantId}/${field.relationTarget === "company" ? "companies" : "contacts"}`} value={text} onChange={(id, name) => { setText(id); setRelatedName(name); setNames((current) => ({ ...current, [id]: name })); }} />
        </div> : <Field className="gap-1.5"><FieldLabel htmlFor={`${id}-value`} className="text-xs">{t("value")}</FieldLabel>
          <Input id={`${id}-value`} type={inputType[field.type] ?? "text"} value={text} className="h-11 lg:h-9" maxLength={500} onChange={(event) => setText(event.target.value)} autoFocus /></Field>)}

        <Button type="button" variant="outline" size="responsive" className="w-full" onClick={stage}>{t(index === null ? "addCondition" : "updateCondition")}</Button>
      </form>}
      {draft.length >= MAX_FILTERS && !field && sourceAt === null && <p className="px-3 py-2 text-xs text-muted-foreground">{t("filterLimit", { max: MAX_FILTERS })}</p>}
      {error && <p role="alert" className="px-3 py-2 text-xs text-destructive">{error}</p>}
    </div>
    <div className="flex flex-wrap items-center gap-2 border-t p-3">
      <Button variant="ghost" size="responsive" className="mr-auto px-2" onClick={() => { setDraft([]); setDraftSources([]); setField(null); setIndex(null); setSourceAt(null); setError(""); }}>{t("clearAll")}</Button>
      <Button variant="outline" size="responsive" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
      <Button size="responsive" onClick={apply}>{t("applyFilter")}</Button>
    </div>
  </>;
}
