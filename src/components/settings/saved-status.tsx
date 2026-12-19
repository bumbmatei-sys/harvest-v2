"use client";
import { useTranslations } from "next-intl";
import type { SettingsAutosaveState } from "@/hooks/use-settings-autosave";

/** The small status line of an autosaving settings page: "Saving…", "Changes saved" or the failure. Silent until something changed. */
export function SavedStatus({ state, className }: { state: SettingsAutosaveState; className?: string }) {
  const t = useTranslations("SettingsDialog.autosave");
  return <p role="status" aria-live="polite" data-autosave={state} className={className ?? "min-h-5 px-1 text-xs text-muted-foreground"}>
    {state === "saving" ? t("saving") : state === "saved" ? t("saved") : state === "error" ? <span className="text-destructive" role="alert">{t("failed")}</span> : null}
  </p>;
}
