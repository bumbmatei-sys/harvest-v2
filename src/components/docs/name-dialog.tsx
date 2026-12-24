"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";

type Props = {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; label: string; initial?: string; submitLabel: string; maxLength?: number; required?: boolean;
  onSubmit: (name: string) => Promise<string | void>;
};
function NameForm({ onOpenChange, label, initial = "", submitLabel, maxLength = 80, required = true, onSubmit, busy, setBusy }: Omit<Props, "open" | "title"> & { busy: boolean; setBusy: (busy: boolean) => void }) {
  const [value, setValue] = useState(initial), [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (required && !value.trim())) return;
    setBusy(true); setError("");
    const result = await onSubmit(value.trim());
    setBusy(false);
    if (typeof result === "string" && result) setError(result); else onOpenChange(false);
  }
  return <form onSubmit={submit} className="space-y-4">
    <div className="space-y-2"><Label htmlFor="docs-name">{label}</Label>
      <Input id="docs-name" className="min-h-11" value={value} maxLength={maxLength} onChange={(e) => setValue(e.target.value)} aria-invalid={Boolean(error)} onFocus={(e) => e.currentTarget.select()} autoFocus /></div>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div>
      <Button type="submit" className="min-h-11 w-full" disabled={busy || (required && !value.trim())}>{busy && <Spinner />}{submitLabel}</Button>
    </div>
  </form>;
}
/** One name field in the shared drawer: new folder, rename folder, rename doc or page. `onSubmit` returns an error text to keep the dialog open. The form is mounted only while open, so it always starts from `initial`. */
export function NameDialog({ open, onOpenChange, title, ...form }: Props) {
  const [busy, setBusy] = useState(false), drawer = useTranslations("ComponentsPhoneDrawer");
  return <PhoneSheet open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
    <PhoneSheetContent fit busy={busy} title={title} closeLabel={drawer("close")} className="overflow-y-auto" data-phone-form="">
      <NameForm onOpenChange={onOpenChange} busy={busy} setBusy={setBusy} {...form} />
    </PhoneSheetContent>
  </PhoneSheet>;
}
