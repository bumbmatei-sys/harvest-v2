"use client";
import { createContext, useContext } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";
import { planHref } from "./plan-rows";

/** The app's configured public address, read by the page (site-address.ts); without one the address being viewed is used. */
const ShareBase = createContext("");
export function ShareBaseProvider({ value, children }: { value: string; children: React.ReactNode }) {
  return <ShareBase.Provider value={value}>{children}</ShareBase.Provider>;
}

/** Shares a plan's page: the phone's share sheet where there is one, otherwise the address is copied. */
export function useSharePlan() {
  const t = useTranslations("ReadingPlans"), base = useContext(ShareBase);
  return async (planId: string, title: string) => {
    const url = new URL(planHref(planId), base || document.baseURI).toString();
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); notify.success(t("linkCopied")); }
    } catch (error) { if ((error as Error).name !== "AbortError") notify.error(t("failed")); }
  };
}
