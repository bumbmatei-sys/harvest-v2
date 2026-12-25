"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Ellipsis, LayoutDashboard, ListChecks, Megaphone, Plus, Rocket, RotateCw, Target, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { RangePicker } from "@/components/social/analytics/range-picker";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { AdsEditPanel, type EditActions } from "@/components/ads/ads-edit-panel";
import { useAdsError } from "@/components/ads/ads-error";
import { AdsHealthBanner } from "@/components/ads/ads-health-banner";
import { AdsPhoneSummary, AdsSummary } from "@/components/ads/ads-summary";
import { AdsPhoneCards, AdsTable, ColumnsMenu } from "@/components/ads/ads-table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useAdsManager } from "@/components/ads/use-ads-manager";
import { bulkItems, columnsFor, flatten, pruneSelection, visibleRows, type ColumnGroup, type ColumnId, type Entity, type Tab } from "@/lib/ads/view";
import { presetRange, todayIn } from "@/lib/social/analytics-view";
import { browserTimeZone } from "@/lib/social/time";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

type Pending = { rows: Entity[]; on: boolean } | null;

/**
 * Social media > Ads. Owner and admin only (the page and every route enforce it). A three-level table (Campaigns, Ad sets, Ads) in the manner of an ads manager: selecting rows on one
 * level filters the next, every row has an on/off switch (turning one on asks first because it can start spending), totals sit under the rows and a columns picker changes what is shown.
 * Numbers come from stored results; a measure nobody reported reads Unavailable, never zero. Everything runs against the in-memory test provider until a real connection is approved.
 */
export function AdsManager({ tenantId, linked }: { tenantId: string; /** An ad account is already linked: decides the header while the list is still being read. */ linked: boolean }) {
  const t = useTranslations("Ads"), explain = useAdsError();
  const [timezone] = useState(() => browserTimeZone()), [today] = useState(() => todayIn(timezone));
  const [range, setRange] = useState(() => presetRange(28, today));
  const data = useAdsManager(tenantId, range);
  const phoneList = usePhoneList();
  const [tab, setTab] = useState<Tab>("campaigns"), [picked, setPicked] = useState<Record<Tab, string[]>>({ campaigns: [], adsets: [], ads: [] });
  const [group, setGroup] = useState<ColumnGroup>("performance"), [custom, setCustom] = useState<ColumnId[]>([]);
  const [opened, setOpened] = useState<string | null>(null), [pending, setPending] = useState<Pending>(null), [busyId, setBusyId] = useState<string | null>(null), [refreshing, setRefreshing] = useState(false), [finding, setFinding] = useState(false);
  const [notice, setNotice] = useState("");

  const flat = useMemo(() => flatten(data.tree), [data.tree]);
  const selection = useMemo(() => pruneSelection(flat, { campaigns: picked.campaigns, adsets: picked.adsets }), [flat, picked.campaigns, picked.adsets]);
  const rows = useMemo(() => visibleRows(flat, tab, selection), [flat, tab, selection]);
  const counts = useMemo(() => ({ campaigns: flat.campaigns.length, adsets: visibleRows(flat, "adsets", selection).length, ads: visibleRows(flat, "ads", selection).length }), [flat, selection]);
  const all = [...flat.campaigns, ...flat.adSets, ...flat.ads];
  const open = all.find((row) => row.id === opened) ?? null;
  const unified = useUnifiedPhone();
  const currency = data.account?.currency ?? "USD", busy = data.status === "loading" || data.reloading;
  const campaignIds = useMemo(() => new Set(visibleRows(flat, "campaigns", selection).map((row) => row.id)), [flat, selection]);

  const toggleNow = async (list: Entity[], on: boolean) => {
    setNotice("");
    try {
      await data.mutate(async () => {
        if (list.length === 1) { setBusyId(list[0].id); await data.api.setStatus({ level: list[0].level, id: list[0].id, status: on ? "active" : "paused", version: list[0].version }); }
        else await data.api.bulkStatus(on ? "active" : "paused", bulkItems(list));
      });
      notify.success(on ? t("table.turnedOn", { count: list.length }) : t("table.turnedOff", { count: list.length }));
    } catch (error) { setNotice(explain(error)); } finally { setBusyId(null); }
  };
  const request = (list: Entity[], on: boolean) => { if (!list.length) return; if (on) setPending({ rows: list, on }); else void toggleNow(list, false); };
  const actions: EditActions = {
    rename: async (row, name) => { await data.mutate(() => data.api.rename({ level: row.level, id: row.id, name, version: row.version })); },
    budget: async (row, change) => { await data.mutate(() => data.api.budget({ level: row.level as "campaign" | "adset", id: row.id, version: row.version, ...change })); },
    toggle: async (row, on) => { await data.mutate(() => data.api.setStatus({ level: row.level, id: row.id, status: on ? "active" : "paused", version: row.version })); },
    remove: async (row) => { await data.mutate(() => data.api.remove({ level: row.level, id: row.id, version: row.version })); setOpened(null); },
  };
  const refresh = async () => { setRefreshing(true); setNotice(""); const result = await data.refresh(); setRefreshing(false); if (result.ok) notify.success(t("refreshed")); else setNotice(t("errors.provider")); };
  const find = async () => { setFinding(true); setNotice(""); try { const result = await data.findAccounts(); if (!result.linked) setNotice(result.connections ? t("empty.noneFound") : t("empty.noConnection")); } catch { setNotice(t("errors.generic")); } finally { setFinding(false); } };

  const base = `/workspaces/${tenantId}/social/ads`;
  const accountSelect = (className: string, phone = false) => <NativeSelect value={data.account?.id ?? ""} onChange={(event) => { data.selectAccount(event.target.value); setPicked({ campaigns: [], adsets: [], ads: [] }); }} className={className} aria-label={t("account.label")} {...(phone ? { "data-ads-phone-account": "" } : { "data-ads-account": "" })}>
    {data.accounts.map((account) => <NativeSelectOption key={account.id} value={account.id}>{t("account.option", { name: account.name, network: t.has(`networks.${account.network}`) ? t(`networks.${account.network}`) : t("networks.other") })}</NativeSelectOption>)}</NativeSelect>;
  // Phones (prototype publish.js `ads()` in the shared phone list header): the account picker with the round Create and More buttons, the level
  // chips with the compact range button, then the count. Refresh, Overview, Rules, Leads and Boost sit in More; desktop keeps its header.
  const moreSheet = <PhoneMoreSheet title={t("title")} label={t("phone.more")} actions={[
        { id: "refresh", label: refreshing ? t("refreshing") : t("refresh"), icon: RotateCw, onSelect: () => void refresh(), hidden: !data.account },
        { id: "overview", label: t("overviewLink"), icon: LayoutDashboard, href: `${base}/overview` },
        { id: "rules", label: t("rulesLink"), icon: ListChecks, href: `${base}/rules` },
        { id: "leads", label: t("leadsLink"), icon: Users, href: `${base}/leads` },
        { id: "boost", label: t("boost"), icon: Rocket, href: `${base}/new?mode=boost&account=${data.account?.id}`, hidden: !data.account },
      ]} />;
  const moreDropdown = <DropdownMenu>
        <DropdownMenuTrigger asChild><PhoneRoundButton label={t("phone.more")} data-ads-more="" className="[[data-unified-phone]_&]:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {data.account && <DropdownMenuItem className="min-h-11" disabled={refreshing} onSelect={() => void refresh()}><RotateCw aria-hidden="true" />{refreshing ? t("refreshing") : t("refresh")}</DropdownMenuItem>}
          <DropdownMenuItem asChild className="min-h-11"><Link href={`${base}/overview`}><LayoutDashboard aria-hidden="true" />{t("overviewLink")}</Link></DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11"><Link href={`${base}/rules`}><ListChecks aria-hidden="true" />{t("rulesLink")}</Link></DropdownMenuItem>
          <DropdownMenuItem asChild className="min-h-11"><Link href={`${base}/leads`}><Users aria-hidden="true" />{t("leadsLink")}</Link></DropdownMenuItem>
          {data.account && <DropdownMenuItem asChild className="min-h-11"><Link href={`${base}/new?mode=boost&account=${data.account.id}`}><Rocket aria-hidden="true" />{t("boost")}</Link></DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>;
  const phoneHead = <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
    <h1 className="sr-only">{t("title")}</h1>
    <div {...phoneListSlot("lead")} className="min-w-0">{data.accounts.length > 0 ? accountSelect("min-h-11 w-full", true) : <span aria-hidden="true" />}</div>
    <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
      {data.account && <PhoneRoundButton asChild label={t("create")} data-list-add=""><Link href={`${base}/new?account=${data.account.id}`}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>}
      {moreSheet}
      {moreDropdown}
    </div>
    {data.account && flat.campaigns.length > 0 && <div {...phoneListSlot("chips")} className="min-w-0"><ChipRow label={t("tabs.label")} labelHidden className="mx-0 px-0"
      chips={(["campaigns", "adsets", "ads"] as const).map((id) => ({ id, label: t(`tabs.${id}`), active: tab === id, onSelect: () => setTab(id) }))} /></div>}
    {/* The unified header lays chips-end over the search field, which only a small round button fits; the date range is a wide pill, so it takes its own row there. */}
    {/* The count sits beside the date range there too: laid over the chips it covered the last one on narrow phones. */}
    {data.account && <div {...phoneListSlot(unified ? "filters" : "chips-end")} className={unified ? "flex items-center justify-between gap-3" : undefined}><RangePicker compact range={range} today={today} onChange={setRange} />
      {unified && flat.campaigns.length > 0 && <p data-phone-count className="text-xs text-muted-foreground">{t("phone.count", { level: tab, count: rows.length })}</p>}</div>}
    {!unified && data.account && flat.campaigns.length > 0 && <p data-phone-count {...phoneListSlot("count")} className="text-muted-foreground">{t("phone.count", { level: tab, count: rows.length })}</p>}
  </div>;
  // With no ad account there is nothing to pick or create: the phone draws Back, the title and More in one header row, as Waiting does.
  // While loading, the server's answer decides, so the header never changes under the person's finger.
  const noAccount = data.status === "loading" ? !linked : !data.account && !["unavailable", "error"].includes(data.status);
  const header = <header className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-3 phone-list:hidden", noAccount && "max-lg:hidden")}>
    <div className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("subtitle", { zone: timezone })}</p></div>
    <div className="flex min-w-0 flex-wrap items-center gap-3 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
      {data.accounts.length > 0 && accountSelect("min-h-11 w-auto min-w-44 max-sm:w-full lg:min-h-9")}
      {data.account && <RangePicker range={range} today={today} onChange={setRange} />}
      {data.account && <Button type="button" variant="outline" size="responsive" disabled={refreshing} onClick={() => void refresh()}><RotateCw aria-hidden="true" />{refreshing ? t("refreshing") : t("refresh")}</Button>}
      <Button asChild variant="outline" size="responsive"><Link href={`/workspaces/${tenantId}/social/ads/overview`}><LayoutDashboard aria-hidden="true" />{t("overviewLink")}</Link></Button>
      <Button asChild variant="outline" size="responsive"><Link href={`/workspaces/${tenantId}/social/ads/rules`}><ListChecks aria-hidden="true" />{t("rulesLink")}</Link></Button>
      <Button asChild variant="outline" size="responsive"><Link href={`/workspaces/${tenantId}/social/ads/leads`}><Users aria-hidden="true" />{t("leadsLink")}</Link></Button>
      {data.account && <Button asChild variant="outline" size="responsive"><Link href={`/workspaces/${tenantId}/social/ads/new?mode=boost&account=${data.account.id}`}><Rocket aria-hidden="true" />{t("boost")}</Link></Button>}
      {data.account && <Button asChild size="responsive"><Link href={`/workspaces/${tenantId}/social/ads/new?account=${data.account.id}`}><Plus aria-hidden="true" />{t("create")}</Link></Button>}
    </div>
  </header>;

  // One no-rows state, in whichever block shows (the phone cards or the desktop table), as the Communities list does.
  const noRows = <EmptyState icon={Target} size="compact" title={t("empty.noRowsTitle")} description={t("empty.noRows")} />;
  let body: React.ReactNode;
  if (data.status === "loading") body = <div className="flex flex-col gap-4 lg:gap-6" data-testid="ads-loading">
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 lg:gap-6">{[0, 1, 2, 3].map((item) => <Card key={item}><CardHeader><Skeleton className="h-5 w-28" /></CardHeader><CardContent><Skeleton className="h-9 w-24" /></CardContent></Card>)}</div>
    <Skeleton className="h-64 w-full" /></div>;
  else if (data.status === "unavailable") body = <EmptyState icon={Target} title={t("states.unavailableTitle")} description={t("states.unavailable")} solid />;
  else if (data.status === "error") body = <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("states.error")}
    <Button type="button" variant="outline" size="responsive" onClick={data.reload}><RotateCw aria-hidden="true" />{t("states.retry")}</Button></AlertDescription></Alert>;
  else if (!data.account) body = <EmptyState illustration="emptyAds" icon={Megaphone} title={t("empty.noAccountsTitle")} description={t("empty.noAccounts")} solid
    action={<Button asChild size="responsive"><Link href={`/workspaces/${tenantId}/social/accounts`}>{t("empty.connect")}</Link></Button>}
    secondary={<Button type="button" variant="outline" size="responsive" disabled={finding} onClick={() => void find()} data-ads-find>{finding ? t("empty.finding") : t("empty.find")}</Button>} />;
  else body = <div className="flex flex-col gap-4 lg:gap-6" data-testid="ads-content" data-ads-ready={busy ? undefined : "true"}>
    <AdsHealthBanner account={data.account} alerts={data.alerts} onDismiss={(id) => void data.mutate(() => data.api.dismissAlert(id)).catch((error) => setNotice(explain(error)))} />
    {data.truncated && <Alert role="status"><AlertDescription>{t("states.truncated")}</AlertDescription></Alert>}
    <div className="phone-list:hidden"><AdsSummary results={data.results} ids={campaignIds} range={range} currency={currency} /></div>
    <div className="hidden phone-list:block"><AdsPhoneSummary results={data.results} ids={campaignIds} range={range} currency={currency} /></div>
    {flat.campaigns.length > 0 && <div className="hidden phone-list:block"><AdsPhoneCards rows={rows} results={data.results} currency={currency} today={today}
      network={t.has(`networks.${data.account.network}`) ? t(`networks.${data.account.network}`) : t("networks.other")} onToggle={(row, on) => request([row], on)} onOpen={(row) => setOpened(row.id)} busyId={busyId} writable
      empty={phoneList && noRows} /></div>}
    {flat.campaigns.length === 0
      ? <EmptyState illustration="emptyAds" icon={Target} title={t("empty.noCampaignsTitle")} description={t("empty.noCampaigns")} solid
        action={<Button asChild size="responsive"><Link href={`/workspaces/${tenantId}/social/ads/new?account=${data.account.id}`}>{t("create")}</Link></Button>}
        secondary={<Button type="button" variant="outline" size="responsive" disabled={refreshing} onClick={() => void refresh()}>{t("refresh")}</Button>} />
      : <div className="phone-list:hidden"><AdsTable tab={tab} rows={rows} results={data.results} currency={currency} today={today} columns={columnsFor(group, custom)} selected={picked[tab]} onSelect={(ids) => setPicked((current) => ({ ...current, [tab]: ids }))}
        tabs={{ value: tab, onChange: setTab, counts }} onToggle={(row, on) => request([row], on)} onOpen={(row) => setOpened(row.id)} busyId={busyId} writable loading={busy && rows.length === 0}
        toolbar={<ColumnsMenu group={group} custom={custom} onGroup={setGroup} onCustom={setCustom} />}
        bulk={<><Button type="button" size="responsive" variant="outline" onClick={() => request(rows.filter((row) => picked[tab].includes(row.id)), true)}>{t("table.bulkOn")}</Button>
          <Button type="button" size="responsive" variant="outline" onClick={() => request(rows.filter((row) => picked[tab].includes(row.id)), false)}>{t("table.bulkOff")}</Button></>}
        empty={!phoneList && noRows} /></div>}
  </div>;

  // While the edit panel is open the page behind it is out of reach (the panel itself is drawn outside this element).
  return <PhoneListHead inert={open !== null} className="flex min-w-0 flex-col gap-6" data-testid="ads-page" aria-busy={busy || undefined} {...(noAccount ? { "data-phone-fullscreen": "", "data-builder-screen": "", "data-tablet-screen": "list", "data-phone-list-head": undefined } : {})}>
    {noAccount && <div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={`/workspaces/${tenantId}/home`} menu={unified ? moreSheet : moreDropdown} /></div>}
    {header}{noAccount ? null : phoneHead}
    {notice && <Alert variant="destructive" role="alert"><AlertDescription>{notice}</AlertDescription></Alert>}
    <div className={busy && data.status !== "loading" ? "opacity-60 transition-opacity" : undefined}>{body}</div>
    <AdsEditPanel row={open} currency={currency} today={today} actions={actions} onClose={() => setOpened(null)} />
    <ConfirmDialog open={pending !== null} onOpenChange={(next) => { if (!next) setPending(null); }} tone="neutral"
      title={pending && pending.rows.length === 1 ? t("confirmOn.title", { name: pending.rows[0].name }) : t("confirmOn.titleMany", { count: pending?.rows.length ?? 0 })}
      description={t("confirmOn.body")} confirmLabel={t("confirmOn.confirm")} cancelLabel={t("confirmOn.cancel")}
      onConfirm={async () => { const current = pending; setPending(null); if (current) await toggleNow(current.rows, true); }} />
  </PhoneListHead>;
}
