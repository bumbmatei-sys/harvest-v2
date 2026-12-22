"use client";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import type { SettingsAutosaveState } from "@/hooks/use-settings-autosave";

/** The autosave line at the foot of a settings screen (the reference's "Changes saved"): what is true now. Before any edit it says the screen saves by itself. */
export function SavedStatus({ state, className }: { state: SettingsAutosaveState; className?: string }) {
  const t = useTranslations("SettingsDialog.autosave");
  return <p role="status" aria-live="polite" data-autosave={state} data-state={state} className={className ?? "st-saved"}>
    {state === "error" ? <span role="alert">{t("failed")}</span> : state === "incomplete" ? <span>{t("incomplete")}</span>
      : <><Check aria-hidden="true" className="size-[15px]" />{state === "saving" ? t("saving") : state === "saved" ? t("saved") : t("idle")}</>}
  </p>;
}
