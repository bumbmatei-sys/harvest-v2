"use client";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Someone saved first. The person's words stay in the fields; one line says so and offers both. */
export function SaveClash({ onMine, onTheirs, disabled, device }: { onMine: () => void; onTheirs: () => void; disabled?: boolean; /** The person's own other device, not somebody else. */ device?: boolean }) {
  const t = useTranslations("SaveClash");
  return <Alert role="alert" data-save-clash=""><AlertDescription className="flex flex-wrap items-center gap-2">
    <span className="text-foreground">{t(device ? "device" : "line")}</span>
    <Button type="button" className="min-h-11" disabled={disabled} onClick={onMine}>{t("mine")}</Button>
    <Button type="button" variant="outline" className="min-h-11" disabled={disabled} onClick={onTheirs}>{t("theirs")}</Button>
  </AlertDescription></Alert>;
}
