"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import type { Audience } from "@/lib/audience";
import type { NavFeature } from "@/lib/navigation";
import type { BrandTheme } from "@/lib/theme-registry";
import { openSection, phoneSettingsQuery, resolveSettingsSections, screenAllowed, settingsHome, settingsParam, settingsViewer, splitSettingsKey, type ShellSettings } from "@/lib/settings-sections";
import { settingsStackKey, settingsStep } from "@/lib/settings-history";
import { backLayers, mergedHistoryState, withoutHarvestMarks, withoutHistoryKey } from "@/lib/back-layers";
import { SettingsContext, type SettingsOpener } from "@/components/settings/settings-context";
import { Spinner } from "@/components/ui/spinner";
import { sharedMessage } from "@/i18n/errors";
import { notify } from "@/lib/toast";
import { withWords } from "@/i18n/with-words";
// Static on purpose: the pop-up's own chunk is fetched lazily, and a stylesheet chunk requested while the device is offline rejects with an Event.
import "@/components/settings/settings.css";

// The pop-up's sections (profile, members, church network, appearance, connections and more) and their words are their own chunk, fetched when Settings
// is opened or a finger is on the way to it (founder, 2 Jan 2027: nothing of it while a page loads).
const load = () => Promise.all([import("@/components/settings/settings-dialog"), import("@/i18n/words/settings.generated.json")])
  .then(([module, words]) => withWords(module.SettingsDialog, words.default));
type Dialog = Awaited<ReturnType<typeof load>>;
/** Kept once it has arrived, so the next opening is at once. */
let arrived: Dialog | undefined, coming: Promise<Dialog> | undefined;
const fetchDialog = () => coming ??= load().then((dialog) => arrived = dialog, (error) => { coming = undefined; throw error; });
const warm = () => { fetchDialog().catch(() => {}); };
export type SettingsShell = { email: string; /** The name shown over the phone Settings list. */ name?: string; /** The shell's own sign out (the profile menu's); the phone list offers it. */ onSignOut?: () => void; signingOut?: boolean; tenantId?: string; ministryName?: string; role?: string; audience?: Audience | null; timeZone?: string; /** The open ministry's theme (Appearance). */ brandTheme?: BrandTheme; features: readonly NavFeature[]; settings: ShellSettings };

/** Writes the section into the URL without a server round trip (Next keeps useSearchParams in step with the History API). */
function sectionUrl(section: string | null) {
  const url = new URL(window.location.href);
  if (section) url.searchParams.set(settingsParam, section); else url.searchParams.delete(settingsParam);
  return url;
}
const stackNow = (): string[] | undefined => window.history.state?.[settingsStackKey];
/** The entries this pop-up pushed, kept too in memory: the router rewrites history.state on some of its own updates. */
const pushed = { stack: [] as string[] };
/**
 * A step back the browser has not made yet. A browser drops an entry written while it is still going back, so what is asked for in between (Settings again,
 * straight after closing it) is kept here and written when the step lands; only the latest request counts.
 */
let travel: { after?: () => void } | null = null;
function goBack(count: number) {
  travel = {};
  const landed = () => { clearTimeout(timer); window.removeEventListener("popstate", landed); const after = travel?.after; travel = null; after?.(); };
  // Should no popstate come (nothing left to go back to), the request is not held for ever.
  const timer = setTimeout(landed, 5_000);
  window.addEventListener("popstate", landed);
  window.history.go(-count);
}
/** Writes `next` into the address, pushing or going back over the pop-up's entries. True when the browser has to travel first (popstate follows). */
function writeSection(next: string | null, over = false, alone = false): boolean {
  if (travel) { travel.after = () => writeSection(next, over, alone); return true; }
  const stack = stackNow() ?? pushed.stack;
  const step = settingsStep(stack, next, !alone && window.matchMedia(phoneSettingsQuery).matches, settingsHome);
  if (step.kind === "back") {
    pushed.stack = step.rest;
    goBack(step.count + (backLayers().onStaleEntry() ? 1 : 0));
    return true;
  }
  if (step.kind === "replace") {
    pushed.stack = step.key === null ? [] : stack.length ? [...stack.slice(0, -1), step.key] : [];
    // An entry a closed layer left behind keeps its mark, so closing still counts it.
    window.history.replaceState(
      pushed.stack.length
        ? mergedHistoryState(window.history.state, { [settingsStackKey]: pushed.stack })
        : withoutHistoryKey(window.history.state, settingsStackKey),
      "",
      sectionUrl(step.key),
    );
    backLayers().sync();
    return false;
  }
  let keys = stack;
  // Opened from a sheet or menu: that one's entry is being left (it closes with this), so it becomes the first of these instead of staying under them.
  let take = !over && Boolean(window.history.state?.harvestLayer) && (!stack.length || backLayers().onStaleEntry());
  for (const key of step.keys) {
    keys = [...keys, key];
    window.history[take ? "replaceState" : "pushState"](mergedHistoryState(withoutHarvestMarks(window.history.state), { [settingsStackKey]: keys }), "", sectionUrl(key));
    take = false;
  }
  pushed.stack = keys;
  backLayers().sync();
  return false;
}
/** An address that arrived with the pop-up already named (a saved link, a redirect, a plain link): puts the closed page under it, so Back closes it first. */
function adopt(key: string) {
  if (stackNow() || pushed.stack.at(-1) === key) return;
  window.history.replaceState(withoutHistoryKey(window.history.state, settingsStackKey), "", sectionUrl(null));
  pushed.stack = [];
  writeSection(key);
}
function Host({ shell, returnRef, alone }: { shell: SettingsShell; returnRef: React.RefObject<HTMLElement | null>; alone: string | null }) {
  const params = useSearchParams();
  const sections = useMemo(() => resolveSettingsSections(settingsViewer({ role: shell.role, hasMinistry: Boolean(shell.tenantId), features: shell.features, settings: shell.settings })), [shell.role, shell.tenantId, shell.features, shell.settings]);
  const fromUrl = params.get(settingsParam);
  // The open section shows at once; the URL follows one write at a time. Each write renders in a router transition and the router writes its own
  // URL back when that render commits, so several writes in flight (quick arrow, Home and End presses) could leave the pop-up on a stale section
  // or the address on a different one than the pop-up shows.
  const [shown, setShown] = useState(fromUrl);
  // `known` is the address value this host last wrote or followed; `writing` is its own write the router has not rendered yet.
  // The effect runs after every render: another writer can change the address while the rendered search value stays the same.
  const known = useRef(fromUrl), writing = useRef<{ value: string | null } | null>(null), travelling = useRef(false);
  useEffect(() => {
    const arrived = () => { travelling.current = false; pushed.stack = stackNow() ?? []; };
    window.addEventListener("popstate", arrived);
    return () => window.removeEventListener("popstate", arrived);
  }, []);
  // No dependency list on purpose (see above). Each branch changes state only when the address or the shown section differs, so it settles.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (travelling.current) return;
    const address = new URL(window.location.href).searchParams.get(settingsParam);
    if (address !== null) adopt(address);
    else if (!stackNow()) pushed.stack = [];
    if (address !== known.current) {
      // Another writer changed the address (the menu opener, a link, back): follow it and drop any write of ours it replaced.
      known.current = address;
      writing.current = null;
      setShown(address);
      return;
    }
    if (writing.current) {
      if (writing.current.value !== fromUrl) return;
      writing.current = null;
    }
    if (shown !== address) {
      known.current = shown;
      writing.current = { value: shown };
      if (writeSection(shown)) { travelling.current = true; writing.current = null; }
    }
  });
  const { section: named, screen: namedScreen, detail: namedDetail } = splitSettingsKey(shown), section = openSection(named, sections), screen = section !== null && section === named && namedScreen !== null && screenAllowed(`${section}/${namedScreen}`, shell.role, shell.features, shell.audience) ? namedScreen : null, detail = screen !== null ? namedDetail : null;
  // Mounted from the first opening on (closing then animates as before); until then nothing of the pop-up is drawn or downloaded on the critical path.
  const [opened, setOpened] = useState(false);
  if (section !== null && !opened) setOpened(true);
  const [, setArrivals] = useState(0), wanted = opened || section !== null;
  useEffect(() => {
    if (!wanted || arrived) return;
    let live = true;
    fetchDialog().then(() => { if (live) setArrivals((count) => count + 1); }, () => {
      if (!live) return;
      // Nothing opened: say why, and let the next press try again.
      notify.error(sharedMessage("Errors.couldNotConnectPleaseTryAgain"));
      setShown(null); setOpened(false);
    });
    return () => { live = false; };
  }, [wanted]);
  if (!wanted) return null;
  if (!arrived) return <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/60" aria-busy="true" data-settings-loading=""><Spinner className="size-6" /></div>;
  const SettingsDialog = arrived;
  return <SettingsDialog open={section !== null} section={section} screen={screen} item={detail} home={shown === settingsHome || (named !== null && section !== named)} sections={sections} shell={shell} alone={alone}
    onSection={setShown} onClose={() => setShown(null)}
    onCloseAutoFocus={(event) => {
      const target = returnRef.current; returnRef.current = null; if (target?.isConnected) { event.preventDefault(); target.focus(); }
      // A key pressed while the pop-up was closing can leave focus on the page with a drawer still open under it: focus goes back into that drawer.
      setTimeout(() => { if (document.activeElement === document.body) [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')].pop()?.focus(); }, 0);
    }} />;
}
/** Provides the opener and renders the pop-up. The search-params reader sits in its own Suspense boundary so static pages still build. */
export function SettingsProvider({ shell, children }: { shell: SettingsShell; children: ReactNode }) {
  const returnRef = useRef<HTMLElement | null>(null);
  // Desktop opens on the first section of the view it starts in: the ministry's for those who run one.
  const first = settingsViewer({ role: shell.role, hasMinistry: Boolean(shell.tenantId) }).staff ? "ministry" : "profile";
  const [alone, setAlone] = useState<string | null>(null);
  const open = useCallback<SettingsOpener["open"]>((section, from, over, byItself = false) => {
    setAlone(byItself && section ? section : null);
    returnRef.current = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    // A phone without a named section opens on the list; a named one has the list under it.
    writeSection(section ?? (window.matchMedia(phoneSettingsQuery).matches ? settingsHome : first), over, byItself);
  }, [first]);
  const value = useMemo<SettingsOpener>(() => ({ open, warm }), [open]);
  return <SettingsContext.Provider value={value}>
    {children}
    <Suspense fallback={null}><Host shell={shell} returnRef={returnRef} alone={alone} /></Suspense>
  </SettingsContext.Provider>;
}
