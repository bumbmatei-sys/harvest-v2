/** Built on the Harvest banner (Shadcn UI Kit item banner1, free, registry retrieved 2026-12-09, approved 2026-12-09: the offline bar). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { CloudUpload, WifiOff } from "lucide-react";
import { Banner, BannerContent, BannerDescription, BannerIcon, BannerTitle } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

/** "Offline · N waiting to send" at the top of the check-in screen; online with actions still waiting, the count with Send now. Show or Hide opens the waiting list. */
export function OfflineBar({ online, waiting, open, onToggle, onSend }: { online: boolean; waiting: number; open: boolean; onToggle: () => void; onSend: () => void }) {
  const t = useTranslations("CheckIn");
  if (online && waiting === 0) return null;
  return <Banner variant={online ? "muted" : "warning"} role="status" aria-live="polite" className="rounded-xl" data-offline-bar="">
    <BannerIcon>{online ? <CloudUpload /> : <WifiOff />}</BannerIcon>
    <BannerContent>
      {online ? <BannerDescription className="text-foreground">{t("waitingCount", { count: waiting })}</BannerDescription>
        : <BannerTitle>{waiting > 0 ? t("offlineWaiting", { count: waiting }) : t("offline")}</BannerTitle>}
    </BannerContent>
    {online && waiting > 0 && <Button type="button" variant="ghost" size="sm" className="max-lg:min-h-11" onClick={onSend}>{t("sendNow")}</Button>}
    {waiting > 0 && <Button type="button" variant="ghost" size="sm" className="max-lg:min-h-11" aria-expanded={open} aria-controls="checkin-waiting" onClick={onToggle}>{t(open ? "hideWaiting" : "showWaiting")}</Button>}
  </Banner>;
}
