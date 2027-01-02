"use client";
import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { usePathname } from "next/navigation";
import { NAVIGATION_EVENT, pendingTarget, SKELETON_DELAY_MS, SKELETON_GIVE_UP_MS } from "@/lib/route-pending";
import { outlineFor } from "@/lib/route-outline";
import { showPendingPage } from "@/lib/pending-page";
import { RouteOutline } from "@/components/route-outline";

/** Where a page's own content sits: the app shell's content box, else the page's main landmark. Headers and bars outside it stay. */
const contentBox = () => document.querySelector<HTMLElement>("[data-shell-content]") ?? document.querySelector<HTMLElement>("main");

/** Where the outline goes inside the box: at the top of what is on screen, so it shows however far the old page was scrolled. */
function placeIn(box: HTMLElement) {
  const own = box.getBoundingClientRect(), style = getComputedStyle(box);
  // The box scrolls inside the app shell's main area; elsewhere the window scrolls, perhaps under a header that stays on top.
  const scroller = box.closest("main");
  const header = document.querySelector("header")?.getBoundingClientRect();
  const top = scroller && scroller !== box ? scroller.getBoundingClientRect().top : header && header.top <= 0 ? Math.max(0, header.bottom) : 0;
  return { top: Math.max(0, top - own.top) + parseFloat(style.paddingTop), left: parseFloat(style.paddingLeft), right: parseFloat(style.paddingRight) };
}

export function RouteSkeleton() {
  const pathname = usePathname();
  const [pending, setPending] = useState<{ box: HTMLElement; path: string; from: string; at: ReturnType<typeof placeIn> } | null>(null);
  useEffect(() => {
    let delay: ReturnType<typeof setTimeout> | undefined, top: ReturnType<typeof setTimeout> | undefined, giveUp: ReturnType<typeof setTimeout> | undefined, watcher: MutationObserver | undefined, box: HTMLElement | null = null;
    let target: string | null = null;
    const clear = () => {
      clearTimeout(delay); clearTimeout(top); clearTimeout(giveUp); watcher?.disconnect(); target = null;
      box?.removeAttribute("data-pending"); box = null; setPending(null); showPendingPage(null);
      document.querySelector("[data-shell-header]")?.removeAttribute("data-pending");
    };
    const start = (path: string) => {
      if (target === path) return;
      clear(); target = path;
      giveUp = setTimeout(clear, SKELETON_GIVE_UP_MS);
      // The title and the menus may move at once; the outline waits, so a quick page never shows one.
      top = setTimeout(() => {
        showPendingPage(path);
        // The old page's own header search and buttons must not be usable for the new one.
        document.querySelector("[data-shell-header]")?.setAttribute("data-pending", "");
      }, 0);
      delay = setTimeout(() => {
        box = contentBox();
        if (!box) return;
        const drawn = box, at = placeIn(drawn);
        flushSync(() => setPending({ box: drawn, path, from: window.location.pathname, at }));
        drawn.setAttribute("data-pending", "");
      }, SKELETON_DELAY_MS);
      // A dialog or sheet opening means the tap did not lead to a page change (or something asked first): put the page back.
      watcher = new MutationObserver((records) => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches("[role=dialog], [role=alertdialog]") || node.querySelector("[role=dialog], [role=alertdialog]"))) { clear(); return; }
        }
      });
      watcher.observe(document.body, { childList: true, subtree: true });
    };
    // Armed in capture (the facts of the click), confirmed in a bubble-phase listener on window: a guard that stops the click (the unsaved-changes "Leave?" ask)
    // or an element that opts out never reaches it, so no outline is drawn for a page change that does not happen.
    let candidate: string | null = null;
    const onCapture = (event: MouseEvent) => {
      candidate = null;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor || anchor.closest("[data-no-route-skeleton]")) return;
      candidate = pendingTarget({
        button: event.button, modifier: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey, defaultPrevented: event.defaultPrevented,
        href: (anchor as HTMLAnchorElement).href, target: anchor.getAttribute("target"), download: anchor.hasAttribute("download"), currentHref: window.location.href,
      });
    };
    const onConfirm = () => { const path = candidate; candidate = null; if (path) start(path); };
    // A button or a row that changes the page from code (router.push) starts no link click.
    const onNavigate = (event: Event) => {
      const { url, type } = (event as CustomEvent<{ url: string; type: string }>).detail;
      // A change back to the page on screen drops the one being waited for: nothing else will arrive.
      // Cleared a turn later: this runs inside the router's own transition, which would hold the change back until the page it replaces arrives.
      if (target && type !== "traverse" && new URL(url, window.location.href).pathname === window.location.pathname) { setTimeout(clear, 0); return; }
      if (type !== "push") return;
      const path = pendingTarget({ button: 0, modifier: false, defaultPrevented: false, href: url, target: null, download: false, currentHref: window.location.href });
      if (path) start(path);
    };
    document.addEventListener("click", onCapture, { capture: true });
    window.addEventListener("click", onConfirm);
    window.addEventListener(NAVIGATION_EVENT, onNavigate);
    // The address changed: the new page is in. (Also the first run: nothing is pending.)
    clear();
    return () => { document.removeEventListener("click", onCapture, { capture: true }); window.removeEventListener("click", onConfirm); window.removeEventListener(NAVIGATION_EVENT, onNavigate); clear(); };
  }, [pathname]);
  // Keyed by where it came from, so an outline never survives onto the page it was waiting for.
  return pending && pending.from === pathname && pending.box.isConnected ? createPortal(<RouteOutline kind={outlineFor(pending.path)} at={pending.at} />, pending.box) : null;
}
