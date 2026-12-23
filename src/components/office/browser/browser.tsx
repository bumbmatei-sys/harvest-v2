/** Harvest-owned composition, no kit code of its own: it orders the Office browser's kit-derived parts (tabs8 tab strip, input-group4 address bar, button-group15 navigation buttons, dashboard-dropdown2 bookmarks, empty-state17 blocked card) with the shared Alert, DropdownMenu, EmptyState (empty-state15) and PhoneDrawer (drawer1). Notes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { AppWindowIcon, EllipsisIcon, ExternalLinkIcon, InfoIcon, PlusIcon, XIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/empty-state";
import { PhoneDrawer } from "@/components/phone-drawer";
import { browserApi, BrowserApiError, browserHost, browserTabsMax, framable, type Bookmark } from "@/lib/office/browser";
import { notify } from "@/lib/toast";
import { AddressBar } from "./address-bar";
import { BrowserBlockedCard } from "./blocked-card";
import { BookmarksMenu } from "./bookmarks-menu";
import { BrowserTabStrip, TabFavicon, type BrowserTabView } from "./browser-tabs";
import { BrowserNavButtons } from "./nav-buttons";

/** How long a frame may take before the screen offers to open the site in a new tab instead. */
export const browserLoadTimeout = 8_000;

type Tab = { id: string; history: string[]; index: number; reload: number };
const blank = (id: string): Tab => ({ id, history: [], index: -1, reload: 0 });
const addressOf = (tab: Tab) => tab.index >= 0 ? tab.history[tab.index] : null;

/**
 * Office › Browser. Tabs live only in this page's state (never stored). Each tab keeps its own back and forward history of the addresses entered here;
 * reload re-mounts the frame. A site is shown in a sandboxed frame with no referrer, loaded by the person's browser: Harvest never fetches, proxies or
 * stores it. A browser cannot reliably tell whether a site refuses to be framed, so a frame that fails or does not load in time shows the blocked card,
 * and "Open in a new tab" is always in the More menu. Bookmarks and the notice dismissal are the person's own, saved on the server.
 */
export function OfficeBrowser({ tenantId, appOrigin, initialBookmarks, noticeDismissed }: { tenantId: string; appOrigin: string; initialBookmarks: Bookmark[]; noticeDismissed: boolean }) {
  const t = useTranslations("OfficeBrowser");
  const api = React.useMemo(() => browserApi(tenantId), [tenantId]);
  const next = React.useRef(1);
  const newId = () => `tab-${next.current++}`;
  const [tabs, setTabs] = React.useState<Tab[]>(() => [blank("tab-0")]);
  const [active, setActive] = React.useState("tab-0");
  const [bookmarks, setBookmarks] = React.useState(initialBookmarks);
  const [notice, setNotice] = React.useState(!noticeDismissed);
  const [switcher, setSwitcher] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const fill = useFillScreen();
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  const address = addressOf(current);
  const bookmark = address ? bookmarks.find((item) => item.url === address) : undefined;
  const views: BrowserTabView[] = tabs.map((tab) => { const at = addressOf(tab); return { id: tab.id, address: at, title: at ? browserHost(at) : t("newTabTitle") }; });

  const update = (id: string, change: (tab: Tab) => Tab) => setTabs((list) => list.map((tab) => tab.id === id ? change(tab) : tab));
  const load = (target: string) => update(current.id, (tab) => ({ ...tab, history: [...tab.history.slice(0, tab.index + 1), target], index: tab.index + 1, reload: 0 }));
  const openTab = () => {
    if (tabs.length >= browserTabsMax) return;
    const tab = blank(newId());
    setTabs((list) => [...list, tab]);
    setActive(tab.id);
  };
  const closeTab = (id: string) => {
    const at = tabs.findIndex((tab) => tab.id === id);
    if (at < 0) return;
    // At least one tab stays open: closing the last one leaves a new, empty tab.
    const rest = tabs.filter((tab) => tab.id !== id), list = rest.length ? rest : [blank(newId())];
    setTabs(list);
    if (id === active || !rest.length) setActive(list[Math.min(at, list.length - 1)].id);
  };

  // Ctrl/Cmd+T opens a tab and Ctrl/Cmd+W closes the current one while focus is on this page (a site inside a frame keeps its own keys).
  const keys = React.useRef({ openTab, closeTab, active });
  React.useEffect(() => { keys.current = { openTab, closeTab, active }; });
  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (key === "t") { event.preventDefault(); keys.current.openTab(); }
      if (key === "w") { event.preventDefault(); keys.current.closeTab(keys.current.active); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function toggleBookmark() {
    if (!address || busy) return;
    setBusy(true);
    try {
      if (bookmark) {
        await api.remove(bookmark.id);
        setBookmarks((list) => list.filter((item) => item.id !== bookmark.id));
        notify.success(t("bookmarkRemoved"));
      } else {
        const saved = await api.add(address);
        setBookmarks((list) => [...list, saved]);
        notify.success(t("bookmarkAdded"));
      }
    } catch (error) {
      notify.error(error instanceof BrowserApiError && error.status === 409 ? t("bookmarkLimit") : t("bookmarkFailed"));
    } finally { setBusy(false); }
  }
  async function rename(item: Bookmark, title: string) {
    try {
      const saved = await api.rename(item.id, title);
      setBookmarks((list) => list.map((entry) => entry.id === saved.id ? saved : entry));
      notify.success(t("bookmarkRenamed"));
      return true;
    } catch { notify.error(t("bookmarkFailed")); return false; }
  }
  async function remove(item: Bookmark) {
    try {
      await api.remove(item.id);
      setBookmarks((list) => list.filter((entry) => entry.id !== item.id));
      notify.success(t("bookmarkRemoved"));
    } catch { notify.error(t("bookmarkFailed")); }
  }
  function dismissNotice() {
    setNotice(false);
    api.dismissNotice().catch(() => undefined);
  }

  const more = (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" className="shrink-0 max-lg:size-11 max-lg:rounded-full" aria-label={t("more")} data-testid="browser-more">
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem disabled={!address} asChild={Boolean(address)}>
          {address ? <a href={address} target="_blank" rel="noopener noreferrer" data-testid="browser-more-open"><ExternalLinkIcon aria-hidden="true" />{t("openInNewTab")}</a>
            : <span><ExternalLinkIcon aria-hidden="true" />{t("openInNewTab")}</span>}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={tabs.length >= browserTabsMax} onSelect={openTab}><PlusIcon aria-hidden="true" />{t("newTab")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => closeTab(current.id)} data-testid="browser-more-close"><XIcon aria-hidden="true" />{t("closeCurrentTab")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    // The screen fills the sheet: one band of tabs and address on top, the site to the edges under it; on phones it ends above the dock.
    <div ref={fill} className="flex h-[calc(100dvh-12rem)] min-h-80 min-w-0 flex-col lg:-m-6 lg:h-[calc(100dvh-20px-3rem)]" data-testid="office-browser">
      <h1 className="sr-only">{t("title")}</h1>
      <Tabs value={current.id} onValueChange={setActive} className="min-h-0 min-w-0 flex-1 gap-0">
        <div className="flex flex-col gap-2 pb-2 lg:border-b lg:px-3" data-testid="browser-band">
          <div className="max-lg:hidden">
            <BrowserTabStrip tabs={views} max={browserTabsMax} onClose={closeTab} onNew={openTab} />
          </div>
          <div className="flex min-w-0 flex-wrap items-start gap-2" data-testid="browser-toolbar">
            {/* Phones: the address fills its own row in the search field's look. */}
            <AddressBar address={address} bookmarked={Boolean(bookmark)} busy={busy} onLoad={load} onToggleBookmark={() => void toggleBookmark()}
              className="basis-0 max-lg:basis-full max-lg:[&_[data-slot=input-group]]:rounded-[12px] max-lg:[&_[data-slot=input-group]]:border-0 max-lg:[&_[data-slot=input-group]]:bg-[var(--hv-search-fill,var(--muted))] max-lg:[&_[data-slot=input-group]]:shadow-none" />
            <div className="flex items-center gap-2 lg:order-first">
              <BrowserNavButtons canBack={current.index > 0} canForward={current.index < current.history.length - 1} canReload={Boolean(address)}
                onBack={() => update(current.id, (tab) => ({ ...tab, index: Math.max(0, tab.index - 1), reload: 0 }))}
                onForward={() => update(current.id, (tab) => ({ ...tab, index: Math.min(tab.history.length - 1, tab.index + 1), reload: 0 }))}
                onReload={() => update(current.id, (tab) => ({ ...tab, reload: tab.reload + 1 }))} />
            </div>
            <Button type="button" variant="outline" className="ms-auto size-11 shrink-0 rounded-full px-0 tabular-nums lg:hidden" onClick={() => setSwitcher(true)}
              aria-label={t("tabCount", { count: tabs.length })} data-testid="browser-tab-count">
              <span aria-hidden="true" className="flex size-6 items-center justify-center rounded-md border-2 border-current text-xs font-semibold">{tabs.length}</span>
            </Button>
            <BookmarksMenu bookmarks={bookmarks} onOpen={(item) => load(item.url)} onRename={rename} onRemove={(item) => void remove(item)} triggerClassName="shrink-0 max-lg:size-11 max-lg:rounded-full" />
            {more}
          </div>
        </div>
        {notice && (
          <Alert className="items-center rounded-none border-x-0 border-t-0 has-[>svg]:grid-cols-[calc(var(--spacing)*4)_1fr_auto]" data-testid="browser-notice" role="status">
            <InfoIcon aria-hidden="true" />
            <AlertDescription>{t("notice")}</AlertDescription>
            <Button type="button" variant="ghost" size="icon" className="-my-1.5 size-8 max-lg:size-11" aria-label={t("dismissNotice")} onClick={dismissNotice} data-testid="browser-notice-dismiss">
              <XIcon aria-hidden="true" />
            </Button>
          </Alert>
        )}
        {tabs.map((tab) => {
          const at = addressOf(tab);
          return (
            <TabsContent key={tab.id} value={tab.id} forceMount className="min-h-0 flex-1 overflow-hidden max-lg:rounded-[16px] data-[state=inactive]:hidden" data-testid="browser-content">
              {at ? <BrowserFrame key={`${tab.index}:${tab.reload}:${at}`} address={at} appOrigin={appOrigin} />
                : <div className="flex h-full items-center justify-center overflow-y-auto"><EmptyState icon={AppWindowIcon} title={t("startTitle")} description={t("startHint")} headingLevel={2} /></div>}
            </TabsContent>
          );
        })}
      </Tabs>
      <PhoneDrawer open={switcher} onOpenChange={setSwitcher} title={t("tabSwitcher")} className="h-[80dvh] max-h-[80dvh]" data-testid="browser-tab-switcher"
        footer={<Button type="button" className="h-11 w-full" data-testid="browser-switcher-new" onClick={() => { openTab(); setSwitcher(false); }} disabled={tabs.length >= browserTabsMax}><PlusIcon aria-hidden="true" />{t("newTab")}</Button>}>
        <ul className="divide-y" aria-label={t("tabs")}>
          {views.map((tab) => (
            <li key={tab.id} className="flex items-center gap-1 pe-2" data-testid="browser-switcher-tab">
              <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 text-start" aria-current={tab.id === current.id ? "page" : undefined}
                onClick={() => { setActive(tab.id); setSwitcher(false); }}>
                <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full border"><TabFavicon address={tab.address} /></div>
                <span className="min-w-0 flex-1 truncate text-sm font-medium aria-[current=page]:text-primary">{tab.title}</span>
              </button>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("closeTab", { title: tab.title })} onClick={() => closeTab(tab.id)} data-testid="browser-switcher-close">
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      </PhoneDrawer>
    </div>
  );
}

/** Sizes the screen to what is left: from where it starts to the foot of the sheet, or to just above the phone's dock. */
function useFillScreen() {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const box = ref.current, main = box?.closest("main");
    if (!box) return;
    const size = () => {
      const top = box.getBoundingClientRect().top + (main?.scrollTop ?? 0);
      const dock = document.querySelector<HTMLElement>("[data-phone-dock]");
      const wide = window.matchMedia("(min-width: 1024px)").matches;
      const dockTop = !wide && dock && dock.getBoundingClientRect().height > 0 ? dock.getBoundingClientRect().top - 8 : null;
      box.style.height = `${Math.max(320, (dockTop ?? window.innerHeight - (wide ? 10 : 8)) - top)}px`;
    };
    size();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(size);
    observer?.observe(document.body);
    window.addEventListener("resize", size);
    return () => { observer?.disconnect(); window.removeEventListener("resize", size); };
  }, []);
  return ref;
}

/**
 * One site in a sandboxed frame (scripts, forms, pop-ups and its own origin, only for the address the person entered; no referrer). The blocked card
 * replaces it when the frame reports an error or no load event arrives within `browserLoadTimeout`.
 */
function BrowserFrame({ address, appOrigin }: { address: string; appOrigin: string }) {
  const t = useTranslations("OfficeBrowser");
  const [state, setState] = React.useState<"loading" | "loaded" | "blocked">("loading");
  React.useEffect(() => {
    if (!framable(address, appOrigin)) return;
    const timer = window.setTimeout(() => setState((now) => now === "loading" ? "blocked" : now), browserLoadTimeout);
    return () => window.clearTimeout(timer);
  }, [address, appOrigin]);
  // Harvest's own origin (the configured app origin, from the server) is never framed (it could lift the sandbox): the card offers it in a new tab.
  const own = !framable(address, appOrigin);
  if (state === "blocked" || own) return <div className="flex h-full items-center justify-center overflow-y-auto" data-reason={own ? "same-origin" : "not-loaded"}><BrowserBlockedCard address={address} title={t("blockedTitle")} description={t("blockedBody")} openLabel={t("openInNewTab")} /></div>;
  return (
      <iframe
        src={address}
        title={browserHost(address)}
        sandbox="allow-scripts allow-forms allow-popups allow-same-origin"
        referrerPolicy="no-referrer"
        allow=""
        className="block h-full w-full border-0 bg-background"
        data-testid="browser-frame"
        data-state={state}
        onLoad={() => setState("loaded")}
        onError={() => setState("blocked")}
      />
  );
}
