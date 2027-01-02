/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/dashboard/(auth)/apps/mail/components/mail.tsx (three panes, one pane at a time on phones); code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useAccountsChanged } from "@/components/social/accounts-changed";
import { useThreadAddress } from "@/hooks/use-thread-address";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft, MessagesSquare, Settings2 } from "lucide-react";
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
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PhoneInboxList } from "@/components/social/phone/phone-inbox-list";
import { useNarrow } from "@/components/phone-nav/narrow";
import { defaultFilters, fetchSidebar, inboxApi, mergeItems, patchItem, type Filters, type InboxItem, type InboxPage } from "@/lib/social/inbox";
import { SocialApiError } from "@/lib/social/api";
import { notify } from "@/lib/toast";
import { harvestReadEndpoint, type HarvestRow } from "@/lib/harvest-inbox";

const emptyList: ListView = { status: "loading", items: [], nextCursor: null, more: "idle", partial: [], pending: [], channels: [], retryAfter: null, refreshFailed: false, local: false };
const pollMs = 30_000;
/** A first page of conversations as the screen holds it. */
const listOf = (page: InboxPage): ListView => ({ ...emptyList, status: "ready", items: mergeItems([], page.items), nextCursor: page.nextCursor, partial: page.partial, pending: page.pendingAccountIds, channels: page.channels, retryAfter: page.retryAfter });

/**
 * Public mode, Social media, Inbox. One list of conversations, comments and mentions from every connected account, with the Harvest-only markers (read,
 * assigned, done, starred) and the live conversation beside it. Message text is read live and never stored. Three panes from 1280px, list and thread from
 * 768px, one pane at a time on phones.
 */
export function Inbox({ first = null, tenantId, canLink, canProject, canTask, canSaved = false, me, sendEnabled, harvest = null, view }: { /** The list read with the page (all conversations), shown until the live read answers. */ first?: InboxPage | null; tenantId: string; me: string; sendEnabled: boolean; /** May link a person to a conversation, and make a task from it. */ canLink: boolean; canProject: boolean; canTask: boolean; canSaved?: boolean; /** The member's community conversations (the phone list's Harvest channel); null when they may not read them or chat is off. */ harvest?: HarvestRow[] | null; view: "inbox" | "settings" }) {
  const t = useTranslations("SocialInbox"), nav = useTranslations("ComponentsAppShell");
  const { setOpenMobile } = useSidebar();
  const exit = contextExit(tenantId, "inbox");
  // The folders and accounts panel is the whole sidebar while the Inbox is open (back arrow on top); without the shell-modes flag it stays inline as before.
  const { hosted, slot } = useContextualSidebar(view === "inbox" && exit ? { title: t("title"), back: { href: exit.href, label: nav(exit.label) }, label: t("sidebarLabel") } : null);
  const { listOpen, toggleList, toggleRef } = useCollapsibleList();
  // What this screen was last time, so that a phone is sent the phone's list, not the computer's, before the scripts have run.
  const mobile = useNarrow();
  const api = useMemo(() => inboxApi(tenantId), [tenantId]);
  const pathname = usePathname(), params = useSearchParams(), selected = params.get("item");
  const [filters, setFilters] = useState<Filters>(defaultFilters), [search, setSearch] = useState("");
  const [list, setList] = useState<ListView>(() => first ? listOf(first) : emptyList), [sidebar, setSidebar] = useState<SidebarView>({ status: "loading", data: null });
  const [harvestRows, setHarvestRows] = useState<HarvestRow[] | null>(harvest), [harvestOnly, setHarvestOnly] = useState(false);
  const [paneOpen, setPaneOpen] = useState(false), [threadRefresh, setThreadRefresh] = useState(0);
  const run = useRef(0), abort = useRef<AbortController | null>(null), etag = useRef<string | null>(null), revision = useRef<string | null>(null);
  // The list on screen is the one sent with the page until a live read has answered: if that read fails, it does not stay.
  const unconfirmed = useRef(!!first);
  // List requests still on their way: what they answer may be from before a change made on this screen.
  const listing = useRef(0);

  // A list load never sets state before its request answers; the handlers that change filters or retry show the skeleton first.
  const loadFirst = useCallback(async () => {
    const mine = ++run.current;
    abort.current?.abort();
    const controller = abort.current = new AbortController();
    listing.current += 1;
    try {
      if (search) {
        const result = await api.metadata({ ...filters, note: search }, undefined, controller.signal);
        if (mine === run.current) setList({ ...emptyList, status: "ready", items: result.items, nextCursor: result.after, local: true });
      } else {
        const result = await api.list(filters, undefined, controller.signal);
        if (mine === run.current) { unconfirmed.current = false; setList(listOf(result)); }
      }
    } catch (error) {
      if (controller.signal.aborted || mine !== run.current) return;
      if (error instanceof SocialApiError && error.unavailable) setList({ ...emptyList, status: "unavailable" });
      else setList((current) => current.status === "ready" && !unconfirmed.current ? { ...current, refreshFailed: true } : { ...emptyList, status: "error" });
    } finally { listing.current -= 1; }
  }, [api, filters, search]);
  const loadFirstRef = useRef(loadFirst);
  useEffect(() => { loadFirstRef.current = loadFirst; });
  useAccountsChanged(useCallback(() => { void loadFirstRef.current(); }, []));
  useEffect(() => { if (view !== "inbox") return; void loadFirst(); return () => abort.current?.abort(); }, [loadFirst, view]);

  async function loadMore() {
    if (!list.nextCursor || list.more === "loading") return;
    const cursor = list.nextCursor, controller = new AbortController(), mine = run.current;
    setList((current) => ({ ...current, more: "loading" }));
    listing.current += 1;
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
    } finally { listing.current -= 1; }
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
  // The first visit syncs while the list loads: count again once it is in, or "Mark all read" stays off until the next poll.
  useEffect(() => { if (list.status === "ready") void loadSidebar(); }, [list.status, loadSidebar]);

  const go = useThreadAddress("item");
  const onChanged = useCallback((id: string, version: number, fields: Partial<InboxItem>) => {
    setList((current) => ({ ...current, items: patchItem(current.items, id, version, fields) }));
    void loadSidebar();
  }, [loadSidebar]);
  const changeFilters = (next: Filters) => { setHarvestOnly(false); setList(emptyList); setFilters(next); };
  const changeSearch = (value: string) => { setList(emptyList); setSearch(value); };
  const retryList = () => { if (list.status !== "ready") setList(emptyList); void loadFirst(); };
  const setRead = (ids: ReadonlySet<string>, value: boolean) => setList((current) => ({ ...current, items: current.items.map((item) => ids.has(item.id) ? { ...item, readInHarvest: value } : item) }));
  // Asked again after a change, so that an answer from before it cannot put the old read marks back.
  const askAgainIfListing = () => { if (listing.current) void loadFirstRef.current(); };
  const unmarkRead = async (ids: string[]) => {
    try {
      await api.unread(ids);
      setRead(new Set(ids), false);
      askAgainIfListing();
      void loadSidebar();
    } catch { notify.error(t("phone.undoSome")); }
  };
  // "Mark all read": everything this person has not read, including what is not loaded here (the server marks their own reads), then the sidebar counts again.
  const markAllRead = async (withCommunity = true) => {
    // Harvest rows are marked through the community chat's own read routes (up to each row's latest revision).
    const showsHarvest = withCommunity && (harvestOnly || (filters.folder === "all" || filters.folder === "unread") && !filters.platform && !filters.account && !filters.kind && !filters.label && !search.trim());
    const community = showsHarvest ? (harvestRows ?? []).filter((row) => row.unread > 0) : [];
    let failed = false, marked: string[] = [];
    if (!harvestOnly) {
      try {
        marked = (await api.readAll()).ids;
        // Every loaded row is read now, whether this press marked it or an earlier one did: also rows that arrived after the press.
        setList((current) => ({ ...current, items: current.items.map((item) => ({ ...item, readInHarvest: true })) }));
        // Then the list is read again: a conversation may have turned unread since the press, and the server says which.
        void loadFirstRef.current();
        void loadSidebar();
      } catch { failed = true; }
    }
    if (community.length) {
      const done = await Promise.all(community.map((row) => fetch(harvestReadEndpoint(row), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ upTo: row.latestRev }) }).then((response) => response.ok, () => false)));
      const read = new Set(community.filter((_, index) => done[index]).map((row) => row.key));
      setHarvestRows((current) => current && current.map((row) => read.has(row.key) ? { ...row, unread: 0 } : row));
      if (read.size < community.length) failed = true;
    }
    if (failed) notify.error(t("phone.markSome"));
    // Undo marks the same social conversations unread again. Community chats have no "unread" route, so the message says they stay read.
    if (marked.length) notify.success(t("phone.markedRead", { count: marked.length }), {
      duration: 10_000, description: community.length ? t("phone.chatsStayRead") : undefined,
      action: { label: t("phone.undo"), onClick: () => void unmarkRead(marked) },
    });
  };
  // "Mark all read" covers every conversation, so it is offered only on a list that shows them all: All or Unread, nothing narrowing it.
  const wholeList = (filters.folder === "all" || filters.folder === "unread") && !filters.platform && !filters.account && !filters.kind && !filters.label && !search.trim();
  // Unread across the whole inbox, not only the rows loaded so far.
  const unreadTotal = sidebar.data ? sidebar.data.folders.unread : list.items.filter((item) => !item.readInHarvest).length;
  const accounts = sidebar.data?.platforms.flatMap((group) => group.accounts) ?? [];
  const accountCount = sidebar.data ? accounts.length : null;
  const header = <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
    <div className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{view === "settings" ? t("settings.title") : t("title")}</h1>{!mobile && view === "settings" && <p className="mt-1 text-sm text-muted-foreground">{t("settings.subtitle")}</p>}</div>
    {view === "settings"
      ? <Button asChild variant="outline" size="responsive"><Link href={pathname} prefetch={false}><ArrowLeft aria-hidden="true" />{t("settings.back")}</Link></Button>
      : <Button asChild variant="outline" size="responsive"><Link href={`${pathname}?view=settings`} prefetch={false}><Settings2 aria-hidden="true" />{t("settings.open")}</Link></Button>}
  </header>;

  if (view === "settings") return <div className="space-y-4">{header}<InboxSettings tenantId={tenantId} api={api} accounts={accounts} loading={sidebar.status === "loading"} failed={sidebar.status === "error"} onRetry={() => void loadSidebar()} /></div>;

  const hint = list.items.find((item) => item.id === selected);
  const filterPane = <InboxFilters tenantId={tenantId} view={sidebar} filters={filters} onFilters={(next) => { changeFilters(next); setPaneOpen(false); if (hosted) setOpenMobile(false); }} onRetry={() => void loadSidebar()} kinds={mobile}
    />;
  // Phones (below 1024px, Harvest Mobile M7): the chat list, then the open conversation full screen over the page (bottom bar hidden, reply pinned).
  if (mobile) return <div className="space-y-4" data-testid="inbox">
    <h1 className="sr-only">{t("title")}</h1>
    <div hidden={!!selected}><PhoneInboxList tenantId={tenantId} view={list} filters={filters} search={search} me={me} accountCount={accountCount}
      platforms={sidebar.data?.platforms.map((group) => group.platform) ?? []} harvest={harvestRows} harvestOnly={harvestOnly} onHarvestOnly={setHarvestOnly} settingsHref={`${pathname}?view=settings`} onMarkAllRead={(harvestOnly ? !search.trim() : wholeList) ? () => void markAllRead() : undefined} unreadTotal={unreadTotal}
      onFilters={changeFilters} onSearch={changeSearch} onSelect={(id) => go({ item: id })} onLoadMore={() => void loadMore()} onRetry={retryList} onFilterPane={() => setPaneOpen(true)} /></div>
    <Sheet open={paneOpen} onOpenChange={setPaneOpen}>
      <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-[25px] p-0 pb-[env(safe-area-inset-bottom)]">
        <SheetHeader><SheetTitle className="text-[17px]">{t("filters")}</SheetTitle><SheetDescription className="sr-only">{t("filtersDescription")}</SheetDescription></SheetHeader>
        {filterPane}
      </SheetContent>
    </Sheet>
    {selected && <section className="fixed inset-0 z-50 flex flex-col bg-background" aria-label={t("thread.label")} data-testid="thread-pane">
      <InboxThread key={selected} canLink={canLink} canProject={canProject} canTask={canTask} canSaved={canSaved} labels={sidebar.data?.labels ?? []} onLabels={() => void loadSidebar()} phone tenantId={tenantId} api={api} itemId={selected} hint={hint} me={me} assignees={sidebar.data?.assignees ?? []} sendEnabled={sendEnabled} refreshKey={threadRefresh} onBack={() => go({ item: null })} onChanged={onChanged} />
    </section>}
  </div>;
  return <div>
    <InboxFrame title={t("title")} hosted={hosted} slot={slot} filterPane={filterPane} labels={{ filters: t("filters"), filtersDescription: t("filtersDescription"), thread: t("thread.label") }}
      paneOpen={paneOpen} onPaneOpenChange={setPaneOpen} selected={!!selected} listOpen={listOpen}
      toggleRef={toggleRef} onToggleList={hosted ? toggleList : undefined} toggleLabels={{ show: t("list.expand"), hide: t("list.collapse") }}
      list={<InboxList onMarkAllRead={wholeList && !harvestOnly ? () => void markAllRead(false) : undefined} unreadTotal={unreadTotal} tenantId={tenantId} view={list} filters={filters} search={search} selected={selected} me={me} accountCount={accountCount}
        onFilters={changeFilters} onSearch={changeSearch} onSelect={(id) => go({ item: id })} onLoadMore={() => void loadMore()} onRetry={retryList} onFilterPane={() => hosted ? setOpenMobile(true) : setPaneOpen(true)} hosted={hosted} settingsHref={`${pathname}?view=settings`} />}
      thread={selected
        ? <InboxThread key={selected} canLink={canLink} canProject={canProject} canTask={canTask} canSaved={canSaved} labels={sidebar.data?.labels ?? []} onLabels={() => void loadSidebar()} tenantId={tenantId} api={api} itemId={selected} hint={hint} me={me} assignees={sidebar.data?.assignees ?? []} sendEnabled={sendEnabled} refreshKey={threadRefresh} onBack={() => go({ item: null })} onChanged={onChanged} />
        : <div className="flex flex-1 items-center justify-center p-6"><EmptyState size="compact" icon={MessagesSquare} title={t("thread.selectTitle")} description={t("thread.select")} /></div>} />
  </div>;
}
