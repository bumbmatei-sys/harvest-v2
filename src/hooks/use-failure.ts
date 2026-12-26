"use client";
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";

export type Failure = "reply" | "signOut" | "pins" | "reading" | "like" | "allRead";

/** Says that something did not work, in one line with "Try again". No action of the person's is allowed to fail silently. */
export function useFailure() {
  const t = useTranslations("Failures");
  return useCallback((what: Failure, retry: () => void) => {
    notify.error(t(what), { id: `failure-${what}`, duration: 10_000, action: { label: t("tryAgain"), onClick: retry } });
  }, [t]);
}
