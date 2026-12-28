"use client";
import { useRemembered } from "@/hooks/use-remembered";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { ArrowUpDown, ChartLine, Check, Copy, Ellipsis, Mail, MoreHorizontal, Plus, Search, SlidersHorizontal } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToolRows } from "@/components/phone-nav/tool-rows";
import { useToolChips } from "@/components/phone-nav/tool-chips";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneItemList, type PhoneItem } from "@/components/phone-nav/phone-item-list";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useIsMobile } from "@/hooks/use-mobile";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { useHydrated } from "@/hooks/use-hydrated";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { phoneFormDialog } from "@/lib/phone-form";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { CalmCover } from "@/components/cards/calm-cover";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import type { StatusTone } from "@/lib/status-tone";
import { TemplatePicker } from "@/components/newsletter/template-picker";
import { useCrmRequest } from "@/components/crm/request";
import { useCreateIntent } from "@/hooks/use-create-intent";
import type { BrandKit } from "@/lib/email/blocks";
import { blankDocument, templateDocument, type TemplateId } from "@/lib/email/templates";

export type CampaignRow = { id: string; name: string; state: string; scheduledAt: string | null; /** When its recipients were chosen: the day a sent one went. */ sentAt: string | null; /** The names of the lists it goes to. */ lists: string[] };
const tones: Record<string, StatusTone> = { draft: "neutral", reviewed: "info", scheduled: "pending", missed: "danger", sending: "pending", sent: "success", cancelled: "neutral", failed: "danger" };
type Sort = "name" | "status";
/** The prototype's campaign chips: All, Draft (draft and reviewed), Scheduled (scheduled and sending), Sent. */
type Show = "all" | "draft" | "scheduled" | "sent";
const shows: Record<Exclude<Show, "all">, readonly string[]> = { draft: ["draft", "reviewed", "missed"], scheduled: ["scheduled", "sending"], sent: ["sent"] };

/**
 * The Campaigns list: a template row to start from, then a searchable, sortable table. Phones (prototype publish.js `newsletterMain` Campaigns, in
 * the shared phone list header): the search with More (sort) and the round add button (opens the template picker full screen), the All, Draft,
 * Scheduled and Sent chips, the count, then one card of list-block13 campaign rows. The template row is the + there.
 */
export function CampaignsList({ timeZone, tenantId, ministryName, campaigns, brand }: { tenantId: string; /** The ministry\'s: times read the same here as in the editor. */ timeZone: string; ministryName: string; campaigns: CampaignRow[]; brand: BrandKit }) {
  const t = useTranslations("NewsletterCampaigns"), tp = useTranslations("NewsletterCampaigns.phone"), crm = useTranslations("Crm"), router = useRouter(), request = useCrmRequest(), phone = useIsMobile(), phoneList = usePhoneList(), hydrated = useHydrated(), unified = useUnifiedPhone(), fromTablet = useMediaQuery("(min-width: 768px)");
  const [show, setShow] = useState<Show>("all");
  const [query, setQuery] = useRemembered<string>("search", ""), [sort, setSort] = useRemembered<Sort>("sort", "name", ["name", "status"]), [error, setError] = useState(""), [picker, setPicker] = useState(false), [busy, setBusy] = useState(false);
  useCreateIntent("newsletter", () => setPicker(true));
  const base = `/workspaces/${tenantId}/newsletter/campaigns`;

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return campaigns.filter((c) => (!needle || c.name.toLowerCase().includes(needle)) && (show === "all" || shows[show].includes(c.state))).sort((a, b) => sort === "status" ? a.state.localeCompare(b.state) || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  }, [campaigns, query, sort, show]);

  // The unified phone (founder's navigation reference): the All chip, the state as a ••• filter, rows that end in a chevron. Campaigns keep no edit
  // time, so there is no Recent chip.
  const tool = useToolChips<Exclude<Show, "all">>({ view: "all", onView: () => {}, recent: false, filter: show === "all" ? null : show, onFilter: (value) => setShow(value ?? "all"),
    filters: (["draft", "scheduled", "sent"] as const).map((id) => ({ id, label: tp(`chips.${id}`) })) });

  async function create(id: TemplateId | "blank") {
    setBusy(true); setError("");
    const doc = id === "blank" ? blankDocument(brand) : templateDocument(id, brand);
    const name = id === "blank" ? t("editor.draft") : t(`templates.${id}.name`);
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/newsletter/campaigns`, { method: "POST", body: { name, subject: name, preheader: null, selection: { listIds: [], segmentIds: [] }, content: doc } });
    setBusy(false);
    if (!result.ok) { setError(t("createFailed")); return; }
    router.push(`${base}/${result.data.id}`);
  }
  async function duplicate(c: CampaignRow) {
    setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/newsletter/campaigns/${c.id}/duplicate`, { method: "POST", body: { name: `${c.name} (2)`.slice(0, 100) } });
    if (!result.ok) { setError(result.error); return; }
    router.push(`${base}/${result.data.id}`);
  }

  const when = (c: CampaignRow) => c.scheduledAt ? new Date(c.scheduledAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone }) : t("notScheduled");
  const rowActions = (c: CampaignRow) => <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("menu", { name: c.name })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => router.push(`${base}/${c.id}`)}>{t("open")}</DropdownMenuItem>
      <DropdownMenuItem className="min-h-11" onSelect={() => router.push(`/workspaces/${tenantId}/newsletter/analytics/${c.id}`)}><ChartLine aria-hidden="true" />{t("analytics")}</DropdownMenuItem>
      <DropdownMenuItem className="min-h-11" onSelect={() => void duplicate(c)}><Copy aria-hidden="true" />{t("duplicate")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>;
  const phoneItems: PhoneItem[] = rows.map((c) => ({ id: c.id, icon: <Mail aria-hidden="true" />, title: c.name, href: `${base}/${c.id}`, data: { "data-campaign-row": c.id },
    badge: <StatusBadge tone={tones[c.state] ?? "neutral"} label={t(`status.${c.state}` as "status.draft")} dot />, meta: when(c), actions: rowActions(c) }));
  // A date at the end of the row: when it will go, or the day it went. A draft has none.
  const ends = (c: CampaignRow) => c.state === "scheduled" || c.state === "missed" ? c.scheduledAt && when(c)
    : ["sent", "partial"].includes(c.state) && (c.scheduledAt ?? c.sentAt) ? new Date(c.scheduledAt ?? c.sentAt!).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone }) : undefined;
  const list = (props: Record<`data-${string}`, string>) => <ToolRows app="newsletter" label={t("heading")} {...props} rows={rows.map((c) => ({
    id: c.id, title: c.name, href: `${base}/${c.id}`, data: { "data-campaign-row": c.id },
    subtitle: [c.state === "missed" ? <span key="missed" className="font-semibold text-destructive">{t("status.missed")}</span> : t(`status.${c.state}` as "status.draft"), c.scheduledAt && when(c)], optionsLabel: t("menu", { name: c.name }),
    wide: { media: <CalmCover seed={c.id} className="size-full" />, subtitle: c.lists.join(", ") || undefined, meta: ends(c), tag: <StatusBadge tone={tones[c.state] ?? "neutral"} label={t(`status.${c.state}` as "status.draft")} /> },
    options: [
      { id: "analytics", label: t("analytics"), icon: ChartLine, href: `/workspaces/${tenantId}/newsletter/analytics/${c.id}` },
      { id: "duplicate", label: t("duplicate"), icon: Copy, onSelect: () => void duplicate(c) },
    ],
  }))} />;
  const sortItems = <><DropdownMenuLabel className="text-xs text-muted-foreground">{t("sort")}</DropdownMenuLabel>
    <DropdownMenuRadioGroup value={sort} onValueChange={(v) => setSort(v as Sort)}><DropdownMenuRadioItem value="name" className="min-h-11">{t("sortName")}</DropdownMenuRadioItem><DropdownMenuRadioItem value="status" className="min-h-11">{t("sortStatus")}</DropdownMenuRadioItem></DropdownMenuRadioGroup></>;
  const stateChips = (["all", "draft", "scheduled", "sent"] as const).map((id) => ({ id, label: tp(id === "draft" ? "chips.drafts" : `chips.${id}`), active: show === id, onSelect: () => setShow(id) }));
  // The ministry's own campaigns come first; with none yet, the templates lead.
  const templates = <section aria-labelledby="nl-templates" className="space-y-3"><h2 id="nl-templates" className="text-sm font-medium text-muted-foreground">{t("startFromTemplate")}</h2>
    <TemplatePicker brand={brand} ministryName={ministryName} busy={busy} onPick={(id) => void create(id)} /></section>;
  return <PhoneListHead className="min-w-0 space-y-8 phone-list:space-y-4" data-campaigns-list>
    <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
      <h1 className="sr-only">{t("heading")}</h1>
      <div {...phoneListSlot("lead")}><InputGroup className="w-full min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" className="min-h-11" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={unified ? tp("search") : t("search")} aria-label={unified ? tp("search") : t("search")} /></InputGroup></div>
      <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
        <PhoneMoreSheet pin="newsletter" title={t("heading")} label={tp("more")} actions={[...tool.actions, ...(["name", "status"] as const).map((key) => ({ id: key, label: t(key === "name" ? "sortName" : "sortStatus"), icon: ArrowUpDown, checked: sort === key, onSelect: () => setSort(key) }))]} />
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={tp("more")} data-campaigns-more="" className="[[data-unified-phone]_&]:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">{sortItems}</DropdownMenuContent></DropdownMenu>
        <PhoneRoundButton label={t("newCampaign")} data-list-add="" onClick={() => setPicker(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
      </div>
      {(!unified || tool.chips.length > 0 || fromTablet) && <div {...phoneListSlot("chips")}>
        {/* A phone keeps All and the filter in More; from 768px every state has its chip, as drawn. */}
        <div className="md:hidden"><ChipRow label={tp("show")} labelHidden className="mx-0 px-0" chips={unified ? tool.chips : stateChips} /></div>
        <div className="max-md:hidden"><ChipRow label={tp("show")} labelHidden className="mx-0 px-0" chips={stateChips} /></div></div>}
      <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{tp("count", { count: rows.length })}</span></p>
    </div>
    {/* With nothing to list, the phone's empty state is in the server's page too, so it is there from the first paint. */}
    {campaigns.length === 0 && (!hydrated || phoneList) && <div className="hidden pt-7 phone-list:block" data-newsletter-empty=""><EmptyState icon={Search} illustration="emptyList" title={t("emptyTitle")}
      action={<Button type="button" className="min-h-11" onClick={() => setPicker(true)}><Plus aria-hidden="true" />{t("newCampaign")}</Button>} /></div>}
    {phone && campaigns.length > 0 && <div className="hidden phone-list:block">{rows.length ? unified ? (
      list({ "data-newsletter-phone-rows": "" })
    ) : <PhoneItemList label={t("heading")} items={phoneItems} />
      : phoneList && <EmptyState icon={Search} size="compact" title={t("noMatch")} />}</div>}
    <div className="min-w-0 space-y-8 phone-list:hidden">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <h1 className="text-page-title font-semibold tracking-tight">{t("heading")}</h1>
        <Badge variant="secondary" className="rounded-md tabular-nums max-lg:hidden">{rows.length}</Badge>
      </div>
      {/* On a tablet the bar above carries back, the title and this menu; from 1024px the title stands here with the one main button. */}
      {fromTablet && phone && <ShellHeaderPortal><div className="ms-auto flex shrink-0"><DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={tp("more")} data-campaigns-sort=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">{sortItems}</DropdownMenuContent></DropdownMenu></div></ShellHeaderPortal>}
      <div className="flex items-center gap-2 max-lg:hidden">
        {campaigns.length > 0 && <div className="relative w-64"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="h-9 rounded-md border-border bg-card ps-9 dark:bg-card" type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>}
        {campaigns.length > 0 && <Popover>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="icon" aria-label={crm("filters")} title={crm("filters")} className="size-9 shrink-0"><SlidersHorizontal className="size-4" aria-hidden="true" /></Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-48 p-1.5">
            <div className="flex flex-col gap-0.5">
              {stateChips.map((chip) => <Button key={chip.id} type="button" variant="ghost" size="sm" className="justify-between font-normal" onClick={chip.onSelect}>{chip.label}{chip.active && <Check className="size-4" aria-hidden="true" />}</Button>)}
            </div>
          </PopoverContent>
        </Popover>}
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" data-campaigns-sort="" className="size-9 shrink-0" aria-label={tp("more")}><Ellipsis aria-hidden="true" className="size-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">{sortItems}</DropdownMenuContent></DropdownMenu>
        <Button type="button" className="min-h-9 px-4" onClick={() => setPicker(true)}><Plus aria-hidden="true" />{t("newCampaign")}</Button>
      </div>
    </header>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {campaigns.length === 0 && templates}
    <section className="space-y-4">
      {campaigns.length > 0 && <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full min-w-52 flex-1 lg:hidden"><Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input className="min-h-11 rounded-full ps-10 shadow-soft" type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <ChipRow label={tp("show")} labelHidden className="mx-0 px-0" chips={stateChips} />
      </div>}
      {campaigns.length === 0 ? !phoneList && <EmptyState illustration="emptyList" title={t("emptyTitle")} description={t("emptyBody")} />
        : rows.length === 0 ? !phoneList && <EmptyState icon={Search} size="compact" title={t("noMatch")} />
        : !phoneList && list({ "data-newsletter-rows": "" })}
    </section>
    {campaigns.length > 0 && templates}
    </div>
    {error && phone && <Alert variant="destructive" className="hidden phone-list:flex"><AlertDescription>{error}</AlertDescription></Alert>}
    <Dialog open={picker} onOpenChange={setPicker}><DialogContent className={cn("max-h-[90dvh] w-full overflow-y-auto sm:max-w-5xl", phoneFormDialog, "max-lg:overflow-y-auto")} data-phone-form=""><DialogHeader><DialogTitle>{t("pickTemplate")}</DialogTitle></DialogHeader>
      <TemplatePicker brand={brand} ministryName={ministryName} busy={busy} onPick={(id) => void create(id)} /></DialogContent></Dialog>
  </PhoneListHead>;
}
