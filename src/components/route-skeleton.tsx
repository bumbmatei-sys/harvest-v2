"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { pendingTarget, SKELETON_DELAY_MS, SKELETON_GIVE_UP_MS } from "@/lib/route-pending";
import { SectionLoading } from "@/components/section-loading";

/**
 * The skeleton for a page change (U01-07), drawn by the shell on in-app navigation only. A tap on an in-app link starts a timer; if the new page has not
 * arrived after 120 ms (so a fast change never flashes it) the skeleton replaces the old page's content until the address changes. It is part of the shell,
 * not a loading boundary, so a full page load and the page's own status are untouched. The wait ends at the address change, and after 10 s whatever happens.
 */
export function RouteSkeleton() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const content = document.querySelector("[data-shell-content]");
    let watcher: MutationObserver | undefined, delay: ReturnType<typeof setTimeout> | undefined, giveUp: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { watcher?.disconnect(); clearTimeout(delay); clearTimeout(giveUp); setVisible(false); content?.removeAttribute("data-pending"); };
    // Armed in capture (the facts of the click), confirmed in a bubble-phase listener on window: a guard that stops the click (the unsaved-changes "Leave?" ask)
    // or an element that opts out never reaches it, so no skeleton is drawn for a page change that does not happen.
    let candidate: string | null = null;
    const onCapture = (event: MouseEvent) => {
      candidate = null;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor || anchor.closest("[data-no-route-skeleton]")) return;
      candidate = pendingTarget({
        button: event.button, modifier: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey, defaultPrevented: event.defaultPrevented,
        href: (anchor as HTMLAnchorElement).href, target: anchor.getAttribute("target"), download: anchor.hasAttribute("download"),
        inOwnPlaceholder: anchor.closest("[data-phone-sections], [data-phone-tabs]") !== null, currentHref: window.location.href,
      });
    };
    const onConfirm = (event: MouseEvent) => {
      const target = candidate; candidate = null;
      if (!target || event.defaultPrevented) return;
      clear();
      delay = setTimeout(() => { setVisible(true); content?.setAttribute("data-pending", ""); }, SKELETON_DELAY_MS);
      giveUp = setTimeout(clear, SKELETON_GIVE_UP_MS);
      // A dialog or sheet opening means the tap did not lead to a page change (or something asked first): put the page back.
      watcher?.disconnect();
      watcher = new MutationObserver((records) => {
        for (const record of records) for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches("[role=dialog], [role=alertdialog]") || node.querySelector("[role=dialog], [role=alertdialog]"))) { clear(); watcher?.disconnect(); return; }
        }
      });
      watcher.observe(document.body, { childList: true, subtree: true });
    };
    document.addEventListener("click", onCapture, { capture: true });
    window.addEventListener("click", onConfirm);
    // The address changed: the new page is in. (Also the first run: nothing is pending.)
    clear();
    return () => { document.removeEventListener("click", onCapture, { capture: true }); window.removeEventListener("click", onConfirm); watcher?.disconnect(); clearTimeout(delay); clearTimeout(giveUp); content?.removeAttribute("data-pending"); };
  }, [pathname]);
  return visible ? <SectionLoading /> : null;
}
