"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { isChange } from "@/lib/data-changed";
import { fieldValue, forgetSaved, guardRouter, hasTypedWords, release, samePage, servedByAnotherBuild, wordsField, type Router } from "@/lib/new-version";
import { notify } from "@/lib/toast";

/** Set once the person has agreed to lose what they typed: a screen's own question on leaving is then not put a second time. */
let agreed = false;
// Listening from the start, so that it is asked before any screen's own listener.
if (typeof window !== "undefined") window.addEventListener("beforeunload", (event) => { if (agreed) event.stopImmediatePropagation(); }, true);

// As this file loads, before any screen has drawn: the root layout places this component first for that reason.
const appRouter = typeof window === "undefined" ? undefined : (window as Window & { next?: { router?: Router } }).next?.router;
if (appRouter) guardRouter(appRouter);

/**
 * Typed words survive a release. When the server is a newer build than the open page, Next answers a refresh by loading the whole page, which empties
 * every field. This one place learns the server's build from our own API's answers (no extra request, so a slow or lost line is never taken for a new
 * version) and, while a typed field would be lost, holds the refresh and says so. With nothing typed, Next loads the new version as before.
 */
export function NewVersion() {
  const t = useTranslations("NewVersion");
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    let newer = false, savedLast = false;
    const typed = new Map<HTMLElement, string>(), start = new WeakMap<HTMLElement, string>();
    const focused = (event: Event) => { const field = wordsField(event.target); if (field) start.set(field, fieldValue(field)); };
    const wrote = (event: Event) => {
      const field = wordsField(event.target);
      if (!field) return;
      for (const old of typed.keys()) if (!old.isConnected) typed.delete(old);
      typed.set(field, start.get(field) ?? "");
    };
    document.addEventListener("focusin", focused, true);
    document.addEventListener("input", wrote, true);

    const send = window.fetch;
    const watched: typeof window.fetch = async (input, init) => {
      const response = await send.call(window, input, init);
      if (servedByAnotherBuild(response.headers)) newer = true;
      const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      if (method !== "GET" && method !== "HEAD" && isChange(method, input instanceof Request ? input.url : String(input), window.location.href)) {
        savedLast = response.ok;
        if (response.ok) forgetSaved(typed, init?.body);
      }
      return response;
    };
    window.fetch = watched;

    // A link to a drawer or a tab of this page would load it anew just the same: it only changes the address while words are typed.
    const followed = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.hasAttribute("download") || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!release.maybe() || !samePage(link.href) || new URL(link.href).search === window.location.search) return;
      event.preventDefault();
      window.history.pushState(null, "", link.href);
      release.held();
    };
    document.addEventListener("click", followed, true);

    // The press is the person's choice; with words still typed it is asked once more before they go. The message is away while that question is open.
    const reload = () => { if (hasTypedWords(typed)) { notify.dismiss("new-version"); setAsking(true); } else window.location.reload(); };
    // A message that arrives over the field being typed in moves the field to the middle of the screen.
    const uncover = () => {
      const field = wordsField(document.activeElement), message = document.querySelector("[data-sonner-toast] [data-action]")?.closest("[data-sonner-toast]");
      if (!field || !message) return;
      const words = field.getBoundingClientRect(), bar = message.getBoundingClientRect();
      if (words.bottom > bar.top && words.top < bar.bottom && words.right > bar.left && words.left < bar.right) field.scrollIntoView({ block: "center" });
    };
    release.maybe = () => newer && hasTypedWords(typed);
    release.held = () => {
      if (!release.maybe()) return false;
      notify.info(t("updated"), { id: "new-version", duration: Infinity, description: savedLast ? t("saved") : undefined, action: { label: t("reload"), onClick: reload } });
      // Once the message has slid into its place.
      window.setTimeout(uncover, 500);
      return true;
    };

    return () => {
      document.removeEventListener("focusin", focused, true);
      document.removeEventListener("input", wrote, true);
      document.removeEventListener("click", followed, true);
      if (window.fetch === watched) window.fetch = send;
      release.maybe = release.held = () => false;
    };
  }, [t]);
  // Cancel leaves the page as old as it was, so the message comes back.
  return <ConfirmDialog open={asking} onOpenChange={(open) => { setAsking(open); if (!open && !agreed) release.held(); }} keepFirst title={t("discardTitle")} description={t("discardBody")} confirmLabel={t("reload")} cancelLabel={t("cancel")}
    onConfirm={() => { agreed = true; window.location.reload(); }} />;
}
