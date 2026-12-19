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
    let delay: ReturnType<typeof setTimeout> | undefined, giveUp: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { clearTimeout(delay); clearTimeout(giveUp); setVisible(false); content?.removeAttribute("data-pending"); };
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!anchor) return;
      const target = pendingTarget({
        button: event.button, modifier: event.metaKey || event.ctrlKey || event.shiftKey || event.altKey, defaultPrevented: event.defaultPrevented,
        href: anchor.getAttribute("href"), target: anchor.getAttribute("target"), download: anchor.hasAttribute("download"),
        inOwnPlaceholder: anchor.closest("[data-phone-sections], [data-phone-tabs]") !== null, origin: window.location.origin, currentPath: window.location.pathname,
      });
      if (!target) return;
      clear();
      delay = setTimeout(() => { setVisible(true); content?.setAttribute("data-pending", ""); }, SKELETON_DELAY_MS);
      giveUp = setTimeout(clear, SKELETON_GIVE_UP_MS);
    };
    document.addEventListener("click", onClick, { capture: true });
    // The address changed: the new page is in. (Also the first run: nothing is pending.)
    clear();
    return () => { document.removeEventListener("click", onClick, { capture: true }); clearTimeout(delay); clearTimeout(giveUp); content?.removeAttribute("data-pending"); };
  }, [pathname]);
  return visible ? <SectionLoading /> : null;
}
