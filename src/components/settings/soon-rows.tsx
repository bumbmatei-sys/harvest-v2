"use client";
import type { LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { SettingsListRow } from "@/components/settings/settings-list";

/** A row of the reference with nothing behind it yet: it keeps its place and says "Coming soon", and is neither a button nor a link. */
export function useSoonRows() {
  const t = useTranslations("SettingsDialog");
  return (icon: LucideIcon, ids: readonly string[]): SettingsListRow[] => ids.map((id) => ({ id: `soon-${id}`, kind: "value", icon, label: t(`soonRows.${id}`), value: t("comingSoon") }));
}
