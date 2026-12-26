"use client";
import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { SignInAgainLine } from "@/components/sign-in-again";
import type { SettingsAutosaveState } from "@/hooks/use-settings-autosave";

/** The autosave line at the foot of a settings screen (the reference's "Changes saved"): what is true now. Before any edit it says the screen saves by itself. */
export function SavedStatus({ state, silent, className }: { state: SettingsAutosaveState; /** The field already says what is wrong. */ silent?: boolean; className?: string }) {
  const t = useTranslations("SettingsDialog.autosave");
  // Signed out, the line with "Sign in" stands here instead: one message.
  return <SignInAgainLine><p role="status" aria-live="polite" data-autosave={state} data-state={state} className={className ?? "st-saved"}>
    {silent ? null : state === "error" ? <span role="alert">{t("failed")}</span> : state === "incomplete" ? <span>{t("incomplete")}</span>
      : <><Check aria-hidden="true" className="size-[15px]" />{state === "saving" ? t("saving") : state === "saved" ? t("saved") : t("idle")}</>}
  </p></SignInAgainLine>;
}
