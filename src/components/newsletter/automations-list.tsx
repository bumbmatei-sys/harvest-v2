"use client";
import { DesktopListHeader } from "@/components/list-header";
import { useRemembered } from "@/hooks/use-remembered";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useTranslations } from "next-intl";
import { ArrowRight, ChevronRight, Mail, MoreHorizontal, Plus, Search, Workflow, Zap } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { phoneRadioTap } from "@/lib/phone-form";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { SearchableSelect } from "@/components/searchable-select";
import { NewListDialog } from "@/components/newsletter/new-list";
import { NewSignupFormDialog } from "@/components/newsletter/new-signup-form";
import { useCrmRequest } from "@/components/crm/request";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePhoneList } from "@/hooks/use-phone-list";
import type { StatusTone } from "@/lib/status-tone";
import type { AutomationTrigger } from "@/lib/newsletter-automations";
import { useServerRows } from "@/hooks/use-server-rows";

export type AutomationRow = { id: string; name: string; state: string; trigger: AutomationTrigger; stepCount: number; running: number; completed: number; stopped: number };
type Options = { lists: { id: string; name: string }[]; forms: { id: string; name: string }[] };
const tones: Record<string, StatusTone> = { draft: "neutral", active: "success", paused: "pending" };

/**
 * The Automations list: a searchable table with enable and pause, and a short drawer to start a new one. Phones (prototype publish.js
 * `workflows(false)`; switch-card1 cards with list-block30's numbered flow line): the search with the round add button, then one card per
 * automation (tile, name and trigger opening it, "trigger → steps", "Newsletter · status" and the on or off switch).
 */
export function AutomationsList({ tenantId, automations, options, names }: { tenantId: string; automations: AutomationRow[]; options: Options; names: { lists: Record<string, string>; forms: Record<string, string> } }) {
  const t = useTranslations("NewsletterAutomations"), c = useTranslations("NewsletterAutomations.create"), router = useRouter(), request = useCrmRequest(), phone = useIsMobile(), phoneList = usePhoneList();
  const [rows, setRows] = useServerRows(automations), [query, setQuery] = useRemembered<string>("search", ""), [error, setError] = useState(""), [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  useCreateIntent("automation", () => setOpen(true));
  const [newList, setNewList] = useState<string | null>(null), [newForm, setNewForm] = useState(false);
  const [name, setName] = useState(c("nameDefault")), [kind, setKind] = useState<"form" | "list">(options.forms.length ? "form" : "list"), [formId, setFormId] = useState(options.forms[0]?.id ?? ""), [listId, setListId] = useState(options.lists[0]?.id ?? "");
  const base = `/workspaces/${tenantId}/newsletter/automations`;
  const shown = useMemo(() => { const needle = query.trim().toLowerCase(); return rows.filter((a) => !needle || a.name.toLowerCase().includes(needle)); }, [rows, query]);
  const triggerLabel = (a: AutomationRow) => a.trigger.type === "form" ? t("triggerForm", { name: names.forms[a.trigger.formId] ?? t("triggerGone") }) : t("triggerList", { name: names.lists[a.trigger.listId] ?? t("triggerGone") });
  const ready = name.trim().length > 0 && (kind === "form" ? Boolean(formId) : Boolean(listId));

  async function create() {
    setBusy(true); setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/newsletter/automations`, { method: "POST", body: { name: name.trim(), trigger: kind === "form" ? { type: "form", formId } : { type: "list", listId } } });
    setBusy(false);
    if (!result.ok) { setError(t("createFailed")); return; }
    router.push(`${base}/${result.data.id}`);
  }
  async function setState(a: AutomationRow, state: "active" | "paused") {
    setError("");
    const current = await request<{ version: number }>(`/api/workspaces/${tenantId}/newsletter/automations/${a.id}`, { method: "GET" });
    if (!current.ok) { setError(t("actionFailed")); return; }
    const result = await request<{ state: string }>(`/api/workspaces/${tenantId}/newsletter/automations/${a.id}`, { method: "PATCH", body: { version: current.data.version, state } });
    if (!result.ok) { setError(t("actionFailed")); return; }
    setRows((list) => list.map((row) => row.id === a.id ? { ...row, state: result.data.state } : row));
  }

  const columns: DataTableColumn[] = [
    { id: "name", header: t("columns.name"), card: "title" }, { id: "trigger", header: t("columns.trigger"), showFrom: "@md" }, { id: "status", header: t("columns.status") },
    { id: "people", header: t("columns.people"), showFrom: "@lg" }, { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions", className: "w-16" },
  ];
  const tableRows: DataTableRow[] = shown.map((a) => ({ id: a.id, label: a.name, cells: {
    name: <Link href={`${base}/${a.id}`} className="flex min-h-11 min-w-0 items-center truncate font-medium hover:underline">{a.name}</Link>,
    trigger: triggerLabel(a), status: <StatusBadge tone={tones[a.state] ?? "neutral"} label={t(`status.${a.state}` as "status.draft")} />,
    people: t("people", { running: a.running, completed: a.completed, stopped: a.stopped }),
    actions: <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("menu", { name: a.name })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => router.push(`${base}/${a.id}`)}>{t("open")}</DropdownMenuItem>
        {a.state === "active" ? <DropdownMenuItem className="min-h-11" onSelect={() => void setState(a, "paused")}>{t("pause")}</DropdownMenuItem>
          : a.stepCount > 0 ? <DropdownMenuItem className="min-h-11" onSelect={() => void setState(a, "active")}>{t("activate")}</DropdownMenuItem> : null}</DropdownMenuContent></DropdownMenu>,
  } }));

  const phoneCards = <ul className="flex flex-col gap-3" aria-label={t("heading")} data-automation-cards>{shown.map((a) => <li key={a.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4" data-automation-card={a.id}>
    <Link href={`${base}/${a.id}`} className="-m-1 flex min-h-11 items-center gap-3 rounded-lg p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground"><Workflow aria-hidden="true" className="size-5" /></span>
      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate font-medium">{a.name}</span><span className="truncate text-[13px] text-muted-foreground">{triggerLabel(a)}</span></span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></Link>
    <p className="flex min-w-0 items-center gap-2 rounded-lg bg-muted/60 px-3 py-2 text-[13px] text-muted-foreground"><Zap aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">{a.trigger.type === "form" ? c("form") : c("list")}</span><ArrowRight aria-hidden="true" className="size-3.5 shrink-0" /><Mail aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="shrink-0">{t("phone.steps", { count: a.stepCount })}</span></p>
    <div className="flex items-center justify-between gap-3">
      <span className="truncate text-xs text-muted-foreground">{t("phone.caption", { status: t(`status.${a.state}` as "status.draft"), people: a.running })}</span>
      <label className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-end"><Switch className={phoneRadioTap} checked={a.state === "active"} disabled={a.state !== "active" && a.stepCount === 0}
        aria-label={t("phone.switch", { name: a.name })} onCheckedChange={(on) => void setState(a, on ? "active" : "paused")} /></label>
    </div>
  </li>)}</ul>;
  return <PhoneListHead className="min-w-0 space-y-6 phone-list:space-y-4" data-automations-list>
    <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
      <h1 className="sr-only">{t("heading")}</h1>
      <div {...phoneListSlot("lead")}><InputGroup className="w-full min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" className="min-h-11" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} aria-label={t("search")} /></InputGroup></div>
      <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
        <PhoneMoreSheet pin="newsletter" title={t("heading")} />
        <PhoneRoundButton label={t("newAutomation")} data-list-add="" onClick={() => setOpen(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton></div>
      <p data-phone-count {...phoneListSlot("count")} className="text-muted-foreground">{t("phone.count", { count: shown.length })}</p>
    </div>
    {phone && <div className="hidden phone-list:block">{error && <Alert variant="destructive" className="mb-3"><AlertDescription>{error}</AlertDescription></Alert>}
      {rows.length === 0 ? phoneList && <EmptyState illustration="emptyList" title={t("emptyTitle")} description={t("emptyBody")}
        action={<Button type="button" className="min-h-11" onClick={() => setOpen(true)}><Plus aria-hidden="true" />{t("newAutomation")}</Button>} /> : shown.length === 0 ? phoneList && <EmptyState icon={Search} size="compact" title={t("noMatch")} /> : phoneCards}</div>}
    <div className="min-w-0 space-y-6 phone-list:hidden">
    <DesktopListHeader className="max-lg:hidden" title={t("heading")} count={rows.length} search={{ value: query, onChange: setQuery, name: t("search") }}
      add={<Button type="button" onClick={() => setOpen(true)}><Plus aria-hidden="true" />{t("newAutomation")}</Button>} />
    <header className="flex flex-wrap items-center justify-between gap-3 lg:hidden">
      <h1 className="text-page-title font-semibold tracking-tight">{t("heading")}</h1>
      <Button type="button" className="min-h-11" onClick={() => setOpen(true)}><Plus aria-hidden="true" />{t("newAutomation")}</Button>
    </header>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <section className="space-y-3">
      <div className="relative min-w-52 max-w-sm lg:hidden"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input className="min-h-11 ps-9" type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
      {rows.length === 0 ? !phoneList && <EmptyState illustration="emptyList" title={t("emptyTitle")} description={t("emptyBody")} />
        : shown.length === 0 ? !phoneList && <EmptyState icon={Search} size="compact" title={t("noMatch")} />
        : <DataTable label={t("heading")} columns={columns} rows={tableRows} />}
    </section>
    </div>
    {open && <QuickSheet formId="automation" title={c("title")} submitLabel={c("submit")} busyLabel={c("submit")} busy={busy} submitDisabled={!ready} error={error}
      onClose={() => setOpen(false)} onSubmit={() => { if (ready) void create(); }}>
      <QuickField id="auto-name" label={c("name")}><Input id="auto-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></QuickField>
      <QuickField id="auto-kind" label={c("startsWhen")}>
        <NativeSelect id="auto-kind" className="w-full" value={kind} onChange={(e) => setKind(e.target.value as "form" | "list")}>
          <NativeSelectOption value="form">{c("form")}</NativeSelectOption><NativeSelectOption value="list">{c("list")}</NativeSelectOption></NativeSelect></QuickField>
      {kind === "form" ? <QuickField id="auto-form" label={c("pickForm")}>
        <SearchableSelect id="auto-form" className="w-full" value={formId || undefined} onChange={(value) => setFormId(value ?? "")} options={options.forms.map((f) => ({ value: f.id, label: f.name }))}
          placeholder={c("chooseForm")} searchLabel={c("searchForms")} emptyLabel={c("noForms")} createNew={{ label: c("newForm"), onSelect: () => setNewForm(true) }} /></QuickField>
        : <QuickField id="auto-list" label={c("pickList")}>
        <SearchableSelect id="auto-list" className="w-full" value={listId || undefined} onChange={(value) => setListId(value ?? "")} options={options.lists.map((l) => ({ value: l.id, label: l.name }))}
          placeholder={c("chooseList")} searchLabel={c("searchLists")} emptyLabel={c("noLists")} createNew={{ label: c("newList"), onSelect: (typed) => setNewList(typed) }} /></QuickField>}
    </QuickSheet>}
    {/* Made on the spot and chosen; what was typed in the dialog behind stays. */}
    <NewListDialog tenantId={tenantId} open={newList !== null} onOpenChange={(value) => { if (!value) setNewList(null); }} initialName={newList ?? ""} onCreated={(id) => { setListId(id); router.refresh(); }} />
    <NewSignupFormDialog tenantId={tenantId} lists={options.lists} open={newForm} onOpenChange={setNewForm} onCreated={(id) => { setFormId(id); router.refresh(); }} />
  </PhoneListHead>;
}
