/** Reuse only: the switchers' own rows, with the shared MinistryMark. Orchestrator ask on #1073: an owner finds a closing ministry without its notice. */
"use client";
import { createContext, useContext } from "react";
import { useTranslations } from "next-intl";

export type ClosingMinistry = { tenantId: string; name: string; daysLeft: number };

const Closing = createContext<readonly ClosingMinistry[]>([]);
export const ClosingMinistriesProvider = ({ value, children }: { value: readonly ClosingMinistry[]; children: React.ReactNode }) => <Closing.Provider value={value}>{children}</Closing.Provider>;

/** The owner's closing ministries, each with its line ("Closing, 23 days left") and the address of its closing screen. */
export function useClosingMinistries() {
  const t = useTranslations("MinistryClosing");
  return useContext(Closing).map((item) => ({ ...item, detail: t("switcherDetail", { days: item.daysLeft }), href: `/workspaces/${item.tenantId}/home` }));
}
