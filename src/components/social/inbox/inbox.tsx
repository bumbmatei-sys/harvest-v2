/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/dashboard/(auth)/apps/mail/components/mail.tsx (three panes, one pane at a time on phones); code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, MessagesSquare, PanelLeftOpen, Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { InboxFrame, useCollapsibleList } from "@/components/inbox/inbox-frame";
import { useSidebar } from "@/components/ui/sidebar";
import { useContextualSidebar } from "@/components/editor/editor-context";
import { contextExit } from "@/lib/navigation";
import { EmptyState } from "@/components/empty-state";
import { InboxFilters, type SidebarView } from "@/components/social/inbox/inbox-filters";
import { InboxList, type ListView } from "@/components/social/inbox/inbox-list";
import { InboxSettings } from "@/components/social/inbox/inbox-settings";
import { InboxThread } from "@/components/social/inbox/inbox-thread";
import { platformLabels } from "@/lib/social/labels";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useSheetHistory } from "@/hooks/use-sheet-history";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PhoneInboxList } from "@/components/social/phone/phone-inbox-list";
import { useIsMobile } from "@/hooks/use-mobile";
import { defaultFilters, fetchSidebar, inboxApi, mergeItems, patchItem, type Filters, type InboxItem } from "@/lib/social/inbox";
import { SocialApiError } from "@/lib/social/api";
import { notify } from "@/lib/toast";
import { harvestReadEndpoint, type HarvestRow } from "@/lib/harvest-inbox";

const emptyList: ListView = { status: "loading", items: [], nextCursor: null, more: "idle", partial: [], pending: [], channels: [], retryAfter: null, refreshFailed: false, local: false };
const pollMs = 30_000;

/**
 * Public mode, Social media, Inbox. One list of conversations, comments and mentions from every connected account, with the Harvest-only markers (read,
 * assigned, done, starred) and the live conversation beside it. Message text is read live and never stored. Three panes from 1280px, list and thread from
 * 768px, one pane at a time on phones.
 */
export function Inbox({ tenantId, me, sendEnabled, harvest = null, view }: { tenantId: string; me: string; sendEnabled: boolean; /** The member's community conversations (the phone list's Harvest channel); null when they may not read them or chat is off. */ harvest?: HarvestRow[] | null; view: "inbox" | "settings" }) {
  const t = useTranslations("SocialInbox"), nav = useTranslations("ComponentsAppShell");
  const { setOpenMobile } = useSidebar();
  const exit = contextExit(tenantId, "inbox");
  // The folders and accounts panel is the whole sidebar while the Inbox is open (back arrow on top); without the shell-modes flag it stays inline as before.
  const { hosted, slot } = useContextualSidebar(view === "inbox" && exit ? { title: t("title"), back: { href: exit.href, label: nav(exit.label) }, label: t("sidebarLabel") } : null);
  const { listOpen, toggleList, listToggle, reopen } = useCollapsibleList();
  const mobile = useIsMobile();
  const api = useMemo(() => inboxApi(tenantId), [tenantId]);
  const router = useRouter(), pathname = usePathname(), params = useSearchParams(), selected = params.get("item");
  const [filters, setFilters] = useState<Filters>(defaultFilters), [search, setSearch] = useState("");
  const [list, setList] = useState<ListView>(emptyList), [sidebar, setSidebar] = useState<SidebarView>({ status: "loading", data: null });
  const [harvestRows, setHarvestRows] = useState<HarvestRow[] | null>(harvest), [harvestOnly, setHarvestOnly] = useState(false);
  const [paneOpen, setPaneOpen] = useState(false), [threadRefresh, setThreadRefresh] = useState(0);
  // The unified phone opens a conversation in a sheet (navigation reference `chat()`); a direct link still opens the full conversation.
  const unified = useUnifiedPhone();
  const [peek, setPeek] = useState<{ id: string; open: boolean } | null>(null);
  const sheetHistory = useSheetHistory(() => setPeek((current) => current && { ...current, open: false }));
  // Typed replies by conversation, kept while the list is open (not state: typing must not re-render the inbox).
  const [drafts] = useState(() => new Map<string, string>());
  const run = useRef(0), abort = useRef<AbortController | null>(null), etag = useRef<string | null>(null), revision = useRef<string | null>(null);

  // A list load never sets state before its request answers; the handlers that change filters or retry show the skeleton first.
  const loadFirst = useCallback(async () => {
    const mine = ++run.current;
    abort.current?.abort();
    const controller = abort.current = new AbortController();
    try {
      if (search) {
        const result = await api.metadata({ ...filters, note: search }, undefined, controller.signal);
        if (mine === run.current) setList({ ...emptyList, status: "ready", items: result.items, nextCursor: result.after, local: true });
      } else {
        const result = await api.list(filters, undefined, controller.signal);
        if (mine === run.current) setList({ ...emptyList, status: "ready", items: mergeItems([], result.items), nextCursor: result.nextCursor, partial: result.partial, pending: result.pendingAccountIds, channels: result.channels, retryAfter: result.retryAfter });
      }
    } catch (error) {
      if (controller.signal.aborted || mine !== run.current) return;
      if (error instanceof SocialApiError && error.unavailable) setList({ ...emptyList, status: "unavailable" });
      else setList((current) => current.status === "ready" ? { ...current, refreshFailed: true } : { ...emptyList, status: "error" });
    }
  }, [api, filters, search]);
  const loadFirstRef = useRef(loadFirst);
  useEffect(() => { loadFirstRef.current = loadFirst; });
  useEffect(() => { if (view !== "inbox") return; void loadFirst(); return () => abort.current?.abort(); }, [loadFirst, view]);

  async function loadMore() {
    if (!list.nextCursor || list.more === "loading") return;
    const cursor = list.nextCursor, controller = new AbortController(), mine = run.current;
    setList((current) => ({ ...current, more: "loading" }));
    try {
      if (list.local) {
        const result = await api.metadata({ ...filters, note: search }, cursor, controller.signal);
        if (mine === run.current) setList((current) => ({ ...current, items: mergeItems(current.items, result.items), nextCursor: result.after, more: "idle" }));
      } else {
        const result = await api.list(filters, cursor, controller.signal);
        if (mine === run.current) setList((current) => ({ ...current, items: mergeItems(current.items, result.items), nextCursor: result.nextCursor, partial: result.partial, pending: result.pendingAccountIds, channels: result.channels, retryAfter: result.retryAfter, more: "idle" }));
      }
    } catch (error) {
      if (mine !== run.current) return;
      // A stale or expired scan starts again from the first page.
      if (error instanceof SocialApiError && error.conflict) void loadFirst();
      else setList((current) => ({ ...current, more: "error" }));
    }
  }

  const loadSidebar = useCallback(async () => {
    try {
      const result = await fetchSidebar(tenantId, etag.current);
      if (!result) return;
      etag.current = result.etag;
      setSidebar({ status: "ready", data: result.sidebar });
      const changed = revision.current !== null && revision.current !== result.sidebar.activityRevision;
      revision.current = result.sidebar.activityRevision;
      if (changed) { void loadFirstRef.current(); setThreadRefresh((value) => value + 1); }
    } catch (error) {
      if (error instanceof DOMException) return;
      setSidebar((current) => current.data ? current : { status: "error", data: null });
    }
  }, [tenantId]);
  // Poll while the tab is visible and online; resume on focus or reconnect.
  useEffect(() => {
    void loadSidebar();
    const tick = () => { if (document.visibilityState === "visible" && navigator.onLine) void loadSidebar(); };
    const timer = window.setInterval(tick, pollMs);
    document.addEventListener("visibilitychange", tick); window.addEventListener("online", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); window.removeEventListener("online", tick); };
  }, [loadSidebar]);

  const go = useCallback((next: Record<string, string | null>) => {
    const query = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(next)) { if (value) query.set(key, value); else query.delete(key); }
    const text = query.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  }, [params, pathname, router]);
  const onChanged = useCallback((id: string, version: number, fields: Partial<InboxItem>) => {
    setList((current) => ({ ...current, items: patchItem(current.items, id, version, fields) }));
    void loadSidebar();
  }, [loadSidebar]);
  const changeFilters = (next: Filters) => { setHarvestOnly(false); setList(emptyList); setFilters(next); };
  const changeSearch = (value: string) => { setList(emptyList); setSearch(value); };
  const retryList = () => { if (list.status !== "ready") setList(emptyList); void loadFirst(); };
  // "Mark all read" on the phone: the unread conversations loaded now (the route takes 25 at a time), then the sidebar counts again.
  const markAllRead = async () => {
    const targets = harvestOnly ? [] : list.items.filter((item) => !item.readInHarvest).slice(0, 25).map(({ id, version }) => ({ id, version }));
    // Harvest rows are marked through the community chat's own read routes (up to each row's latest revision); the social rows through the bulk route.
    const showsHarvest = harvestOnly || (filters.folder === "all" || filters.folder === "unread") && !filters.platform && !filters.account && !filters.kind && !filters.label && !search.trim();
    const community = showsHarvest ? (harvestRows ?? []).filter((row) => row.unread > 0) : [];
    if (targets.length === 0 && community.length === 0) return;
    let failed = false;
    if (targets.length) {
      try {
        const { results } = await api.bulk(targets, { action: "read", value: true });
        setList((current) => ({ ...current, items: results.reduce((items, result) => result.status === "updated" && result.version !== undefined ? patchItem(items, result.id, result.version, { readInHarvest: true }) : items, current.items) }));
        void loadSidebar();
        if (results.some((result) => result.status !== "updated")) failed = true;
      } catch { failed = true; }
    }
    if (community.length) {
      const done = await Promise.all(community.map((row) => fetch(harvestReadEndpoint(row), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ upTo: row.latestRev }) }).then((response) => response.ok, () => false)));
      const marked = new Set(community.filter((_, index) => done[index]).map((row) => row.key));
      setHarvestRows((current) => current && current.map((row) => marked.has(row.key) ? { ...row, unread: 0 } : row));
      if (marked.size < community.length) failed = true;
    }
    if (failed) notify.error(t("phone.markSome"));
  };
  const accounts = sidebar.data?.platforms.flatMap((group) => group.accounts) ?? [];
  const accountCount = sidebar.data ? accounts.length : null;
  const header = <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
    <div className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{view === "settings" ? t("settings.title") : t("title")}</h1>{!mobile && <p className="mt-1 text-sm text-muted-foreground">{view === "settings" ? t("settings.subtitle") : t("subtitle")}</p>}</div>
    {view === "settings"
      ? <Button asChild variant="outline" size="responsive"><Link href={pathname} prefetch={false}><ArrowLeft aria-hidden="true" />{t("settings.back")}</Link></Button>
      : <Button asChild variant="outline" size="responsive"><Link href={`${pathname}?view=settings`} prefetch={false}><Settings2 aria-hidden="true" />{t("settings.open")}</Link></Button>}
  </header>;

  if (view === "settings") return <div className="space-y-4">{header}<InboxSettings tenantId={tenantId} api={api} accounts={accounts} loading={sidebar.status === "loading"} failed={sidebar.status === "error"} onRetry={() => void loadSidebar()} /></div>;

  const hint = list.items.find((item) => item.id === selected);
  const filterPane = <InboxFilters tenantId={tenantId} view={sidebar} filters={filters} onFilters={(next) => { changeFilters(next); setPaneOpen(false); if (hosted) setOpenMobile(false); }} onRetry={() => void loadSidebar()} kinds={mobile}
    />;
  const openConversation = (id: string) => {
    if (!unified) { go({ item: id }); return; }
    setPeek({ id, open: true });
    sheetHistory.opened();
  };
  const peekHint = list.items.find((item) => item.id === peek?.id);
  const openFull = (id: string) => { sheetHistory.leave(); setPeek(null); go({ item: id }); };
  // Phones (below 1024px, Harvest Mobile M7): the chat list, then the open conversation full screen over the page (bottom bar hidden, reply pinned).
  if (mobile) return <div className="space-y-4" data-testid="inbox">
    <div hidden={!!selected}><PhoneInboxList tenantId={tenantId} view={list} filters={filters} search={search} me={me} accountCount={accountCount}
      platforms={sidebar.data?.platforms.map((group) => group.platform) ?? []} harvest={harvestRows} harvestOnly={harvestOnly} onHarvestOnly={setHarvestOnly} settingsHref={`${pathname}?view=settings`} onMarkAllRead={() => void markAllRead()}
      onFilters={changeFilters} onSearch={changeSearch} onSelect={openConversation} onLoadMore={() => void loadMore()} onRetry={retryList} onFilterPane={() => setPaneOpen(true)} /></div>
    <PhoneSheet open={!!peek?.open && !selected} onOpenChange={(open) => { if (!open) sheetHistory.close(); }}>
      {peek && <PhoneSheetContent title={peekHint?.title ?? t("thread.label")} closeLabel={nav("phoneBack")} dirty={false} data-conversation-sheet="">
        {peekHint && <p className="-mt-2 text-center text-xs text-muted-foreground">{platformLabels[peekHint.account.platform]}</p>}
        <Button type="button" variant="ghost" className="mx-auto h-11 text-[13px] text-muted-foreground" onClick={() => openFull(peek.id)}>{t("thread.openFull")}</Button>
        <div className="flex min-h-[45dvh] flex-1 flex-col overflow-hidden">
          <InboxThread key={peek.id} phone sheet tenantId={tenantId} api={api} itemId={peek.id} hint={peekHint} me={me} assignees={sidebar.data?.assignees ?? []} sendEnabled={sendEnabled} refreshKey={threadRefresh}
            draft={drafts.get(peek.id)} onDraft={(text) => drafts.set(peek.id, text)} onBack={sheetHistory.close} onChanged={onChanged} />
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <Sheet open={paneOpen} onOpenChange={setPaneOpen}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-[25px] p-0 pb-[env(safe-area-inset-bottom)]">
        <SheetHeader><SheetTitle className="text-[17px]">{t("filters")}</SheetTitle><SheetDescription className="sr-only">{t("filtersDescription")}</SheetDescription></SheetHeader>
        {filterPane}
      </SheetContent>
    </Sheet>
    {selected && <section className="fixed inset-0 z-50 flex flex-col bg-background" aria-label={t("thread.label")} data-testid="thread-pane">
      <InboxThread key={selected} phone tenantId={tenantId} api={api} itemId={selected} hint={hint} me={me} assignees={sidebar.data?.assignees ?? []} sendEnabled={sendEnabled} refreshKey={threadRefresh} onBack={() => go({ item: null })} onChanged={onChanged} />
    </section>}
  </div>;
  return <div className="space-y-4">
    {header}
    <InboxFrame hosted={hosted} slot={slot} filterPane={filterPane} labels={{ filters: t("filters"), filtersDescription: t("filtersDescription"), thread: t("thread.label") }}
      paneOpen={paneOpen} onPaneOpenChange={setPaneOpen} selected={!!selected} listOpen={listOpen}
      reopenBar={<Button ref={reopen} type="button" variant="outline" size="responsive" aria-expanded={false} aria-controls="inbox-list-pane" onClick={() => toggleList(true)} data-testid="list-expand"><PanelLeftOpen aria-hidden="true" />{t("list.expand")}</Button>}
      list={<InboxList tenantId={tenantId} view={list} filters={filters} search={search} selected={selected} me={me} accountCount={accountCount}
        onFilters={changeFilters} onSearch={changeSearch} onSelect={(id) => go({ item: id })} onLoadMore={() => void loadMore()} onRetry={retryList} onFilterPane={() => hosted ? setOpenMobile(true) : setPaneOpen(true)} hosted={hosted} onCollapse={() => toggleList(false)} collapseRef={listToggle} />}
      thread={selected
        ? <InboxThread key={selected} tenantId={tenantId} api={api} itemId={selected} hint={hint} me={me} assignees={sidebar.data?.assignees ?? []} sendEnabled={sendEnabled} refreshKey={threadRefresh} onBack={() => go({ item: null })} onChanged={onChanged} />
        : <div className="flex flex-1 items-center justify-center p-6"><EmptyState size="compact" icon={MessagesSquare} title={t("thread.selectTitle")} description={t("thread.select")} /></div>} />
  </div>;
}
