"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Check } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { contactKinds, type ContactKind } from "@/lib/contact-kinds";
import { useRecord } from "./record-context";

/** The "Kind of person" choice: any of member, visitor, donor, as shadcn ToggleGroup chips. A label set by hand; nothing sets it automatically. */
export function KindsField({ value, onChange, disabled }: { value: readonly ContactKind[]; onChange: (next: ContactKind[]) => void; disabled?: boolean }) {
  const t = useTranslations("Crm");
  return <ToggleGroup type="multiple" size="sm" aria-label={t("kindOfPerson")} disabled={disabled} value={[...value]}
    onValueChange={(next) => onChange(contactKinds.filter((kind) => next.includes(kind)))} className="-my-1">
    {contactKinds.map((kind) => <ToggleGroupItem key={kind} value={kind}>{value.includes(kind) && <Check aria-hidden="true" />}<span>{t(`kinds.${kind}`)}</span></ToggleGroupItem>)}
  </ToggleGroup>;
}

/** The person page's kinds: saved on each tap with the record's version; read only shows the words. */
export function PersonKinds({ value }: { value: ContactKind[] }) {
  const t = useTranslations("Crm");
  const { sendTo, writable } = useRecord();
  const [shown, setShown] = useState(value), [seen, setSeen] = useState(value.join()), [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (value.join() !== seen) { setSeen(value.join()); setShown(value); }
  async function change(next: ContactKind[]) {
    const before = shown;
    setShown(next); setError(""); setBusy(true);
    const failed = await sendTo("", { kinds: next });
    setBusy(false);
    if (failed) { setShown(before); setError(failed); }
  }
  return <div className="space-y-1.5">
    <p className="text-xs text-muted-foreground">{t("kindOfPerson")}</p>
    {writable ? <KindsField value={shown} onChange={(next) => void change(next)} disabled={busy} />
      : <p className="text-sm">{shown.length ? shown.map((kind) => t(`kinds.${kind}`)).join(", ") : <span className="text-muted-foreground">{t("empty")}</span>}</p>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}
