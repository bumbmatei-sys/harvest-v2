"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/**
 * An open inline edit whose saved value someone else changed: theirs is said, and the typed words stay until the person chooses. Nothing is saved by
 * leaving the field. The buttons keep the field focused, so choosing is one press.
 */
export function ChangedMeanwhile({ theirs, onMine, onTheirs }: { theirs: string; onMine: () => void; onTheirs: () => void }) {
  const t = useTranslations("Crm");
  return <div role="alert" data-changed-meanwhile="" className="space-y-1 text-xs text-destructive">
    <p className="break-words">{theirs ? t("changedToMeanwhile", { value: theirs }) : t("clearedMeanwhile")}</p>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" className="min-h-11" onMouseDown={(event) => event.preventDefault()} onClick={onMine}>{t("saveMine")}</Button>
      <Button type="button" variant="ghost" className="min-h-11" onMouseDown={(event) => event.preventDefault()} onClick={onTheirs}>{t("keepTheirs")}</Button>
    </div>
  </div>;
}
