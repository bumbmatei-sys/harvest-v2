"use client";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { fieldValue, hasTypedWords, release, servedByAnotherBuild, wordsField } from "@/lib/new-version";
import { notify } from "@/lib/toast";

/**
 * Typed words survive a release. When the server is a newer build than the open page, Next answers a refresh by loading the whole page, which empties
 * every field. This one place learns the server's build from our own API's answers (no extra request, so a slow or lost line is never taken for a new
 * version) and, while a typed field would be lost, holds the refresh and says so. With nothing typed, Next loads the new version as before.
 */
export function NewVersion() {
  const t = useTranslations("NewVersion");
  useEffect(() => {
    let newer = false;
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
      return response;
    };
    window.fetch = watched;

    release.held = () => {
      if (!newer || !hasTypedWords(typed)) return false;
      notify.info(t("updated"), { id: "new-version", duration: Infinity, action: { label: t("reload"), onClick: () => window.location.reload() } });
      return true;
    };

    return () => {
      document.removeEventListener("focusin", focused, true);
      document.removeEventListener("input", wrote, true);
      if (window.fetch === watched) window.fetch = send;
      release.held = () => false;
    };
  }, [t]);
  return null;
}
