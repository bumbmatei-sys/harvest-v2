"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { stepsDown } from "../lib/history-steps";

const leaving = "harvest-before-navigate";
/**
 * For code that navigates without a link (a keyboard choice in a command list, a push after saving): true when a page with unsaved changes took over, so the
 * caller must not navigate. The page then shows its Leave or Stay question.
 */
export function navigationBlocked(href: string) {
  const url = new URL(href, location.href);
  if (url.href === location.href) return false;
  return !window.dispatchEvent(new CustomEvent(leaving, { cancelable: true, detail: url.href }));
}

/** The two addresses are the same page, and differ at most in whether the Settings pop-up is open over it (`?settings=`). */
export function onlySettingsDiffers(from: string, to: string) {
  const [a, b] = [new URL(from), new URL(to)];
  for (const url of [a, b]) url.searchParams.delete("settings");
  return a.origin === b.origin && a.pathname === b.pathname && a.search === b.search && new URL(from).searchParams.get("settings") !== new URL(to).searchParams.get("settings");
}

/**
 * Shared editor guard (extracted unchanged from the Connect landing editor for reuse by EditorShell consumers).
 * While `guarded` is true, in-app links, Back/Forward and closing the tab ask before leaving.
 * Returns the pending destination for a confirm dialog; set it to null to stay, navigate to it to leave.
 */
export function useUnsavedChangesGuard(guarded: boolean) {
  const [destination, setDestination] = useState<string | null>(null);
  const guardedRef = useRef(guarded);
  useLayoutEffect(() => { guardedRef.current = guarded; }, [guarded]);
  useEffect(() => {
    function unload(event: BeforeUnloadEvent) { if (guardedRef.current) { event.preventDefault(); event.returnValue = ""; } }
    function click(event: MouseEvent) {
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      if (!guardedRef.current || !anchor || anchor.hasAttribute("data-settings-link") || anchor.target === "_blank" || anchor.hasAttribute("download") || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const url = new URL(anchor.href, location.href);
      if (url.href === location.href || (url.pathname === location.pathname && url.search === location.search && url.hash) || onlySettingsDiffers(location.href, url.href)) return;
      event.preventDefault(); event.stopPropagation(); setDestination(url.href);
    }
    function ask(event: Event) { if (guardedRef.current) { event.preventDefault(); setDestination((event as CustomEvent<string>).detail); } }
    // Navigation API cancels history before the route changes. Older browsers use the
    // capture-phase popstate fallback below; beforeunload protects full-document navigation.
    const navigation = (window as unknown as { navigation?: EventTarget }).navigation;
    function navigate(event: Event) {
      const e = event as Event & { navigationType?: string; destination?: { url: string }; canIntercept?: boolean };
      // A traversal to this same address only closes a sheet or dialog (lib/back-layers), and one that only moves the Settings pop-up leaves nothing.
      if (guardedRef.current && e.navigationType === "traverse" && e.cancelable && e.destination && e.destination.url !== location.href && !onlySettingsDiffers(location.href, e.destination.url)) { e.preventDefault(); setDestination(e.destination.url); }
    }
    const editorUrl = location.href, editorState = history.state;
    function pop(event: Event) {
      if (navigation || !guardedRef.current) return;
      const destination = new URL(location.href), editor = new URL(editorUrl);
      if ((destination.pathname === editor.pathname && destination.search === editor.search) || onlySettingsDiffers(editor.href, destination.href)) return;
      // Next has not handled this event yet. Restore the editor's URL/state before
      // asking; explicit Leave navigates to the actual destination, regardless of
      // how many entries Back/Forward traversed. The compatibility fallback replaces
      // the forward branch while preserving the draft and chosen destination.
      event.preventDefault(); history.pushState(editorState, "", editorUrl); setDestination(destination.href);
    }
    window.addEventListener(leaving, ask);
    window.addEventListener("harvest-before-history", pop);
    window.addEventListener("beforeunload", unload); document.addEventListener("click", click, true); navigation?.addEventListener("navigate", navigate);
    return () => { window.removeEventListener(leaving, ask); window.removeEventListener("harvest-before-history", pop); window.removeEventListener("beforeunload", unload); document.removeEventListener("click", click, true); navigation?.removeEventListener("navigate", navigate); };
  }, []);
  /**
   * Confirmed leave: stop guarding, then go to the pending destination. The editor's entry is not kept under it, so the phone's Back cannot return to what
   * was left: the page already underneath is gone back to, any other takes the editor's place.
   */
  function leave() {
    guardedRef.current = false;
    if (!destination) return;
    const steps = stepsDown(destination, true);
    if (steps > 0) history.go(-steps); else location.replace(destination);
  }
  /** For an editor that has just kept the work itself: stop asking, so it can go where it was headed. */
  function release() { guardedRef.current = false; }
  return { destination, setDestination, leave, release };
}
