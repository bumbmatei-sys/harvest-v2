/** Harvest-owned composition, no kit code of its own: it orders the Office browser's kit-derived parts (tabs8 tab strip, input-group4 address bar, button-group15 navigation buttons, dashboard-dropdown2 bookmarks, empty-state17 blocked card) with the shared Alert, DropdownMenu, EmptyState (empty-state15) and PhoneDrawer (drawer1). Notes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { AppWindowIcon, CheckIcon, EllipsisIcon, ExternalLinkIcon, MaximizeIcon, MinimizeIcon, PlusIcon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { EmptyState } from "@/components/empty-state";
import { PhoneDrawer } from "@/components/phone-drawer";
import { PhoneHeaderActions } from "@/components/phone-nav/header-actions";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { sheetPrimary } from "@/components/personal/tool-screen";
import { browserApi, BrowserApiError, browserHost, browserTabsMax, framable, type Bookmark } from "@/lib/office/browser";
import { notify } from "@/lib/toast";
import { DrawerClose } from "./drawer-close";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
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

  const fill = useFillScreen(), phone = useIsMobile();
  const [blocked, setBlocked] = React.useState<string | null>(null);
  const current = tabs.find((tab) => tab.id === active) ?? tabs[0];
  const address = addressOf(current);
  // A site that cannot be shown (never loads, or Harvest's own address) has nothing to fill the screen with.
  const shows = address !== null && address !== blocked && framable(address, appOrigin);
  const full = useFullScreen(shows);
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
        <Button variant="outline" size="icon" className="shrink-0 max-lg:size-11" aria-label={t("more")} data-testid="browser-more">
          <EllipsisIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52" sheetTitle={t("title")}>
        {address ? <DropdownMenuItem asChild><a href={address} target="_blank" rel="noopener noreferrer" data-testid="browser-more-open"><ExternalLinkIcon aria-hidden="true" />{t("openInNewTab")}</a></DropdownMenuItem>
          : <DropdownMenuItem disabled><ExternalLinkIcon aria-hidden="true" />{t("openInNewTab")}</DropdownMenuItem>}
        {phone && <DropdownMenuItem disabled={!shows} onSelect={full.enter} data-testid="browser-more-fullscreen"><MaximizeIcon aria-hidden="true" />{t("fullScreen")}</DropdownMenuItem>}
        {/* On a phone the sheet's rows are evenly spaced. */}
        {!phone && <DropdownMenuSeparator />}
        <DropdownMenuItem disabled={tabs.length >= browserTabsMax} onSelect={openTab}><PlusIcon aria-hidden="true" />{t("newTab")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => closeTab(current.id)} data-testid="browser-more-close"><XIcon aria-hidden="true" />{t("closeCurrentTab")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    // The screen fills the sheet: one band of tabs and address on top, the site to the edges under it. On phones the address sits in the header like every
    // search field, the site runs to the screen's edges and the dock floats over it.
    <div ref={fill} className="flex h-[calc(100dvh-12rem)] min-h-80 min-w-0 flex-col lg:-m-6 lg:h-[calc(100dvh-20px-3rem)]" data-testid="office-browser">
      <h1 className="sr-only">{t("title")}</h1>
      <Tabs value={current.id} onValueChange={setActive} className="min-h-0 min-w-0 flex-1 gap-0">
        <PhoneListHead className="flex flex-col lg:gap-2 lg:border-b lg:px-3 lg:pb-2" data-testid="browser-band">
          <div className="max-lg:hidden">
            <BrowserTabStrip tabs={views} active={current.id} max={browserTabsMax} onClose={closeTab} onNew={openTab} />
          </div>
          <div {...phoneListFlat} className="flex min-w-0 items-start gap-2" data-testid="browser-toolbar">
            <div {...phoneListSlot("lead")} data-browser-lead="" className="relative min-w-0 flex-1 lg:order-2">
              <AddressBar address={address} bookmarked={Boolean(bookmark)} busy={busy} onLoad={load} onToggleBookmark={() => void toggleBookmark()} />
            </div>
            <div data-browser-bar="" className="flex items-center gap-2 max-lg:justify-between max-lg:py-2 lg:contents">
              <BrowserNavButtons canBack={current.index > 0} canForward={current.index < current.history.length - 1} canReload={Boolean(address)}
                onBack={() => update(current.id, (tab) => ({ ...tab, index: Math.max(0, tab.index - 1), reload: 0 }))}
                onForward={() => update(current.id, (tab) => ({ ...tab, index: Math.min(tab.history.length - 1, tab.index + 1), reload: 0 }))}
                onReload={() => update(current.id, (tab) => ({ ...tab, reload: tab.reload + 1 }))} className="phone-actions lg:order-1" />
              <PhoneHeaderActions className="lg:order-3">
                {phone && <Button type="button" variant="outline" size="icon" className="size-11 tabular-nums" onClick={() => setSwitcher(true)}
                  aria-label={t("tabCount", { count: tabs.length })} data-testid="browser-tab-count">
                  <span aria-hidden="true" className="flex size-[21px] items-center justify-center rounded-md border-2 border-current text-xs font-semibold">{tabs.length}</span>
                </Button>}
                <BookmarksMenu bookmarks={bookmarks} onOpen={(item) => load(item.url)} onRename={rename} onRemove={(item) => void remove(item)} triggerClassName="shrink-0 max-lg:size-11" />
                {more}
              </PhoneHeaderActions>
            </div>
          </div>
        </PhoneListHead>
        {/* One quiet line, gone once dismissed. */}
        {notice && (
          <div className="text-muted-foreground flex items-center gap-2 pb-1 text-xs lg:border-b lg:px-4 lg:py-1" data-testid="browser-notice" role="status">
            <p className="min-w-0 flex-1">{t("notice")}</p>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 max-lg:size-11" aria-label={t("dismissNotice")} onClick={dismissNotice} data-testid="browser-notice-dismiss">
              <XIcon aria-hidden="true" />
            </Button>
          </div>
        )}
        {tabs.map((tab) => {
          const at = addressOf(tab);
          return (
            // Full screen lifts the open tab over the whole screen by its class alone: the frame stays mounted, so the site neither reloads nor loses its place.
            <TabsContent key={tab.id} value={tab.id} forceMount data-testid="browser-content" data-full={full.on && tab.id === current.id ? "" : undefined}
              className={cn("min-h-0 flex-1 overflow-hidden data-[state=inactive]:hidden", full.on && tab.id === current.id
                ? "bg-background fixed inset-0 z-[100] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]" : "max-lg:-mx-4")}>
              {at ? <BrowserFrame key={`${tab.index}:${tab.reload}:${at}`} address={at} appOrigin={appOrigin} onBlocked={setBlocked} />
                : <div className="flex h-full items-center justify-center overflow-y-auto max-lg:pb-[var(--phone-dock-space,6rem)]"><EmptyState icon={AppWindowIcon} title={t("startTitle")} description={t("startHint")} headingLevel={2} className="border-0" /></div>}
              {full.on && tab.id === current.id && <div className="absolute right-[calc(1rem+env(safe-area-inset-right))] bottom-[calc(1rem+env(safe-area-inset-bottom))]"><Button type="button" variant="outline" size="icon" aria-label={t("exitFullScreen")} onClick={full.leave} data-testid="browser-exit-fullscreen"
                className="bg-background/70 shadow-soft size-11 rounded-full backdrop-blur">
                <MinimizeIcon aria-hidden="true" /></Button></div>}
            </TabsContent>
          );
        })}
      </Tabs>
      <PhoneDrawer open={switcher} onOpenChange={setSwitcher} title={t("tabSwitcher")} trailing={<DrawerClose onClose={() => setSwitcher(false)} />} className="h-[80dvh] max-h-[80dvh]" data-testid="browser-tab-switcher"
        footer={<Button type="button" className={sheetPrimary} data-testid="browser-switcher-new" onClick={() => { openTab(); setSwitcher(false); }} disabled={tabs.length >= browserTabsMax}><PlusIcon aria-hidden="true" />{t("newTab")}</Button>}>
        <ul className="divide-y" aria-label={t("tabs")}>
          {views.map((tab) => (
            <li key={tab.id} ref={tab.id === current.id ? showOpenTab : undefined} className={cn("flex items-center gap-1 pe-2", tab.id === current.id && "bg-accent")} data-testid="browser-switcher-tab">
              <button type="button" className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 text-start" aria-current={tab.id === current.id ? "page" : undefined}
                onClick={() => { setActive(tab.id); setSwitcher(false); }}>
                <div className="bg-muted flex size-9 shrink-0 items-center justify-center rounded-full border"><TabFavicon address={tab.address} /></div>
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{tab.title}</span>
                {tab.id === current.id && <CheckIcon aria-hidden="true" className="text-primary size-5 shrink-0" />}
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

/**
 * Full screen for the open site. Entering adds one history step, so the phone's Back button leaves full screen before it closes anything else. Leaving
 * any other way (the button, the system's own exit, a blocked site) only switches it off: the site's own links add steps to the same history, so going
 * back would move the site instead. The step left behind is passed over once, when a later Back reaches it. Where the phone can hide its system bars
 * it does (an iPhone cannot: the site fills the app's window).
 */
function useFullScreen(shows: boolean) {
  const [on, setOn] = React.useState(false);
  if (on && !shows) setOn(false);
  const step = React.useRef(false), showing = React.useRef(false);
  React.useEffect(() => { showing.current = on && shows; }, [on, shows]);
  React.useEffect(() => {
    const back = () => {
      if (!step.current || window.history.state?.browserFull) return;
      step.current = false;
      if (showing.current) setOn(false); else window.history.back();
    };
    // Leaving the system's full screen (Android's Back does this first) leaves ours too.
    const system = () => { if (!document.fullscreenElement) setOn(false); };
    window.addEventListener("popstate", back);
    document.addEventListener("fullscreenchange", system);
    return () => { window.removeEventListener("popstate", back); document.removeEventListener("fullscreenchange", system); };
  }, []);
  React.useEffect(() => {
    if (!on) return;
    return () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); };
  }, [on]);
  const enter = () => {
    if (!window.history.state?.browserFull) window.history.pushState({ ...window.history.state, browserFull: true }, "");
    step.current = true;
    setOn(true);
    void document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => undefined);
  };
  return { on: on && shows, enter, leave: () => setOn(false) };
}

/** The tab switcher opens at the open tab. */
const showOpenTab = (row: HTMLLIElement | null) => row?.scrollIntoView({ block: "nearest" });

/** Sizes the screen to what is left: to the foot of the sheet, or on phones to the foot of the screen (the dock floats over it). */
function useFillScreen() {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const box = ref.current, main = box?.closest("main"), content = box?.closest<HTMLElement>("[data-shell-content]");
    if (!box) return;
    const size = () => {
      const top = box.getBoundingClientRect().top + (main?.scrollTop ?? 0);
      const wide = window.matchMedia("(min-width: 1024px)").matches;
      box.style.height = `${Math.max(320, window.innerHeight - (wide ? 10 : 0) - top)}px`;
      // The shell keeps room for the dock under its content; here the site takes it, so the page does not scroll.
      box.style.marginBottom = !wide && content ? `-${getComputedStyle(content).paddingBottom}` : "";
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
function BrowserFrame({ address, appOrigin, onBlocked }: { address: string; appOrigin: string; onBlocked: (address: string | null) => void }) {
  const t = useTranslations("OfficeBrowser");
  const [state, setState] = React.useState<"loading" | "loaded" | "blocked">("loading");
  React.useEffect(() => {
    if (!framable(address, appOrigin)) return;
    const timer = window.setTimeout(() => setState((now) => now === "loading" ? "blocked" : now), browserLoadTimeout);
    return () => window.clearTimeout(timer);
  }, [address, appOrigin]);
  // Harvest's own origin (the configured app origin, from the server) is never framed (it could lift the sandbox): the card offers it in a new tab.
  const own = !framable(address, appOrigin);
  React.useEffect(() => { if (state === "blocked") onBlocked(address); else if (state === "loaded") onBlocked(null); }, [state, address, onBlocked]);
  if (state === "blocked" || own) return <div className="flex h-full items-center justify-center overflow-y-auto max-lg:pb-[var(--phone-dock-space,6rem)]" data-reason={own ? "same-origin" : "not-loaded"}><BrowserBlockedCard address={address} title={t("blockedTitle")} description={t("blockedBody")} openLabel={t("openInNewTab")} /></div>;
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
