/** The shared CardsEmptyState (Shadcn UI Kit item empty-state11, premium, approved 2026-12-06 and for this screen 2026-12-09). */
"use client";
import { useTranslations } from "next-intl";
import { CloudUpload, Hand, QrCode } from "lucide-react";
import { CardsEmptyState } from "@/components/cards-empty-state";
import { Button } from "@/components/ui/button";

/** Shown when the check-in list could not be read because the device is offline and nothing is in memory yet. */
export function OfflineEmpty({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("CheckIn");
  const cards = [
    { icon: QrCode, label: t("cards.pass"), badge: "bg-accent-blue-soft text-accent-blue" },
    { icon: Hand, label: t("cards.tap"), badge: "bg-accent-sand-soft text-accent-sand" },
    { icon: CloudUpload, label: t("cards.send"), badge: "bg-accent-sage-soft text-accent-sage" },
  ] as const;
  return <CardsEmptyState cards={cards} title={t("offlineTitle")} data-checkin-offline=""
    action={<Button type="button" variant="outline" className="min-h-11 bg-background lg:min-h-9" onClick={onRetry}>{t("tryAgain")}</Button>} />;
}
