/** Harvest-owned use of the shared EmptyState with the offline drawing. */
"use client";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

/** Shown when the check-in list could not be read because the device is offline and nothing is in memory yet. */
export function OfflineEmpty({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("CheckIn");
  return <div data-checkin-offline=""><EmptyState illustration="offline" title={t("offlineTitle")} headingLevel={2} action={<Button type="button" className="min-h-11" onClick={onRetry}>{t("tryAgain")}</Button>} /></div>;
}
