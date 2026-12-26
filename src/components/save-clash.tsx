"use client";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** One field both sides changed: its name on the screen and what the other side stored. */
export type TheirField = { label: string; value: string };

/** Someone saved first. The person's words stay in the fields; one line says so, shows theirs and offers both. */
export function SaveClash({ theirs, onMine, onTheirs, disabled, device }: { theirs: readonly TheirField[]; onMine: () => void; onTheirs: () => void; disabled?: boolean; /** The person's own other device, not somebody else. */ device?: boolean }) {
  const t = useTranslations("SaveClash"), box = useRef<HTMLDivElement>(null);
  // A save can be refused while the person is further down the page.
  useEffect(() => { box.current?.scrollIntoView({ block: "nearest" }); }, []);
  return <Alert ref={box} role="alert" data-save-clash=""><AlertDescription className="grid w-full gap-2">
    <p className="text-foreground">{t(device ? "device" : "line")}</p>
    {theirs.length > 0 && <ul className="grid gap-1" data-save-clash-theirs="">{theirs.map((field) => <li key={field.label} className="text-foreground break-words whitespace-pre-line">
      <span className="text-muted-foreground">{t("name", { name: field.label })}</span> {field.value || t("empty")}</li>)}</ul>}
    <div className="grid grid-cols-2 gap-2 sm:flex">
      <Button type="button" className="h-11 min-h-11 rounded-full" disabled={disabled} onClick={onMine}>{t("mine")}</Button>
      <Button type="button" variant="outline" className="h-11 min-h-11 rounded-full" disabled={disabled} onClick={onTheirs}>{t("theirs")}</Button>
    </div>
  </AlertDescription></Alert>;
}
