"use client";
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";

export type Failure = "reply" | "signOut" | "pins" | "appOrder" | "reading" | "like" | "allRead";

const failureId = (what: Failure, of?: string) => of ? `failure-${what}-${of}` : `failure-${what}`;

/** The same thing worked later: its message goes, or it would say "not saved" of what is saved and its Try again would undo it. `of` names the one thing. */
export function worked(what: Failure, of?: string) {
  notify.dismiss(failureId(what, of));
}

/** Says that something did not work, in one line with "Try again". No action of the person's is allowed to fail silently. */
export function useFailure() {
  const t = useTranslations("Failures");
  return useCallback((what: Failure, retry: () => void, of?: string) => {
    notify.error(t(what), { id: failureId(what, of), action: { label: t("tryAgain"), onClick: retry } });
  }, [t]);
}
