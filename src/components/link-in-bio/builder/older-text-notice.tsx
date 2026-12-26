/** Harvest-owned: text typed on this device that the server's page has moved past. Nothing is put back until the person says so. No kit code. */
"use client";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function OlderTextNotice({ what, onUse, onDiscard }: { /** Which block or line it belongs to. */ what: string; onUse: () => void; onDiscard: () => void }) {
  const t = useTranslations("LinkInBio.older");
  return <Alert role="status" data-older-text=""><AlertDescription className="flex flex-col gap-2">
    <span className="font-medium text-foreground">{t("title")}</span><span className="break-words">{what}</span>
    <span className="flex gap-2"><Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={onUse}>{t("use")}</Button><Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={onDiscard}>{t("discard")}</Button></span>
  </AlertDescription></Alert>;
}
