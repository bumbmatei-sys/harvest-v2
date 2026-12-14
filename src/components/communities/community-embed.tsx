"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { leavesForOwn, ministryReturn, toEmbedded, toOwn } from "@/lib/community-embed";
import { rememberCommunityReturn } from "@/components/communities/community-return";

/**
 * Keeps a community opened inside the ministry app in the ministry shell: a plain click on a link to one of the community's member screens (the
 * screens write the community's own address) opens the same screen under the ministry address. Below 1024px the community opens in its own shell
 * as before (founder, 6 Dec 2026), so a phone is sent to the community's own address and the in-shell view is never drawn there. The forward is an
 * in-app navigation (no full page reload) and remembers the ministry page the person came from, so the community's back button returns there (14 Dec).
 */
export function CommunityEmbedScope({ slug, base, children }: { slug: string; base: string; children: React.ReactNode }) {
  const router = useRouter(), pathname = usePathname();
  useEffect(() => {
    const phone = window.matchMedia("(max-width: 1023.98px)");
    const leave = () => {
      if (!phone.matches) return;
      rememberCommunityReturn(slug, ministryReturn(base));
      router.replace(`${toOwn(pathname, slug, base)}${window.location.search}${window.location.hash}`);
    };
    leave();
    phone.addEventListener("change", leave);
    return () => phone.removeEventListener("change", leave);
  }, [pathname, slug, base, router]);
  function onClickCapture(event: React.MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = (event.target as Element | null)?.closest?.("a[href]");
    if (!anchor || (anchor.getAttribute("target") ?? "_self") !== "_self" || anchor.hasAttribute("download")) return;
    const href = anchor.getAttribute("href") ?? "", next = toEmbedded(href, slug, base);
    // Chat and messages leave for the community's own shell: remember the ministry page, so its home button comes back here (14 Dec).
    if (!next) { if (leavesForOwn(href, slug)) rememberCommunityReturn(slug, ministryReturn(base)); return; }
    event.preventDefault();
    router.push(next);
  }
  return <div className="min-w-0 max-lg:hidden" data-community-embedded="" onClickCapture={onClickCapture}>{children}</div>;
}
