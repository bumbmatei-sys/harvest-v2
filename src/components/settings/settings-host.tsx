"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import type { Audience } from "@/lib/audience";
import type { NavFeature } from "@/lib/navigation";
import type { BrandTheme } from "@/lib/theme-registry";
import { openSection, phoneSettingsQuery, resolveSettingsSections, screenAllowed, settingsHome, settingsParam, settingsViewer, splitSettingsKey, type ShellSettings } from "@/lib/settings-sections";
import { SettingsContext, type SettingsOpener } from "@/components/settings/settings-context";
import { useIdlePreload } from "@/hooks/use-idle-preload";
// Static on purpose: the pop-up's own chunk is fetched lazily, and a stylesheet chunk requested while the device is offline rejects with an Event.
import "@/components/settings/settings.css";

// Phase 8 speed: the pop-up's sections (profile, members, church network, appearance, connections and more) are their own chunk, fetched while
// the page is idle and drawn from the first time Settings opens, instead of being part of every ministry page's first load.
const loadDialog = () => import("@/components/settings/settings-dialog");
const SettingsDialog = dynamic(() => loadDialog().then((module) => module.SettingsDialog), { loading: () => null });

export type SettingsShell = { email: string; /** The name shown over the phone Settings list. */ name?: string; /** The shell's own sign out (the profile menu's); the phone list offers it. */ onSignOut?: () => void; signingOut?: boolean; tenantId?: string; ministryName?: string; role?: string; audience?: Audience | null; timeZone?: string; /** The open ministry's theme (Appearance). */ brandTheme?: BrandTheme; features: readonly NavFeature[]; settings: ShellSettings };

/** Writes the section into the URL without a server round trip (Next keeps useSearchParams in step with the History API). */
function writeSection(section: string | null) {
  const url = new URL(window.location.href);
  if (section) url.searchParams.set(settingsParam, section); else url.searchParams.delete(settingsParam);
  window.history.replaceState(null, "", url);
}
function Host({ shell, returnRef }: { shell: SettingsShell; returnRef: React.RefObject<HTMLElement | null> }) {
  const params = useSearchParams();
  const sections = useMemo(() => resolveSettingsSections(settingsViewer({ role: shell.role, hasMinistry: Boolean(shell.tenantId), features: shell.features, settings: shell.settings })), [shell.role, shell.tenantId, shell.features, shell.settings]);
  const fromUrl = params.get(settingsParam);
  // The open section shows at once; the URL follows one write at a time. Each write renders in a router transition and the router writes its own
  // URL back when that render commits, so several writes in flight (quick arrow, Home and End presses) could leave the pop-up on a stale section
  // or the address on a different one than the pop-up shows.
  const [shown, setShown] = useState(fromUrl);
  // `known` is the address value this host last wrote or followed; `writing` is its own write the router has not rendered yet.
  // The effect runs after every render: another writer can change the address while the rendered search value stays the same.
  const known = useRef(fromUrl), writing = useRef<{ value: string | null } | null>(null);
  // No dependency list on purpose (see above). Each branch changes state only when the address or the shown section differs, so it settles.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    const address = new URL(window.location.href).searchParams.get(settingsParam);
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
      writeSection(shown);
    }
  });
  const { section: named, screen: namedScreen, detail: namedDetail } = splitSettingsKey(shown), section = openSection(named, sections), screen = section !== null && section === named && namedScreen !== null && screenAllowed(`${section}/${namedScreen}`, shell.role, shell.features, shell.audience) ? namedScreen : null, detail = screen !== null ? namedDetail : null;
  // Mounted from the first opening on (closing then animates as before); until then nothing of the pop-up is drawn or downloaded on the critical path.
  const [opened, setOpened] = useState(false);
  if (section !== null && !opened) setOpened(true);
  useIdlePreload(loadDialog);
  if (!opened && section === null) return null;
  return <SettingsDialog open={section !== null} section={section} screen={screen} item={detail} home={shown === settingsHome || (named !== null && section !== named)} sections={sections} shell={shell}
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
  const open = useCallback<SettingsOpener["open"]>((section, from) => {
    returnRef.current = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    // A phone opens on the Settings list (`home`); desktop on the first section, as before.
    writeSection(section ?? (window.matchMedia(phoneSettingsQuery).matches ? settingsHome : first));
  }, [first]);
  const value = useMemo<SettingsOpener>(() => ({ open }), [open]);
  return <SettingsContext.Provider value={value}>
    {children}
    <Suspense fallback={null}><Host shell={shell} returnRef={returnRef} /></Suspense>
  </SettingsContext.Provider>;
}
