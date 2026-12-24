/** Harvest-owned: the name-only short create of a picker's "New …", in the shared quick drawer (bottom drawer on a phone, dialog on a computer). */
"use client";
import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";

type Props = {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; label: string; initial?: string; submitLabel: string; maxLength?: number;
  /** Returns an error text to keep the drawer open. */
  onSubmit: (name: string) => Promise<string | void>;
};

function NameFields({ onOpenChange, title, label, initial = "", submitLabel, maxLength = 80, onSubmit }: Omit<Props, "open">) {
  const id = useId();
  const [name, setName] = useState(initial), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit() {
    if (busy || !name.trim()) return;
    setBusy(true); setError("");
    const failed = await onSubmit(name.trim());
    setBusy(false);
    if (failed) setError(failed); else onOpenChange(false);
  }
  return <QuickSheet formId="name" title={title} submitLabel={submitLabel} busyLabel={submitLabel} busy={busy} submitDisabled={!name.trim()} error={error}
    onClose={() => onOpenChange(false)} onSubmit={() => void submit()}>
    <QuickField id={id} label={label}><Input id={id} value={name} maxLength={maxLength} required autoFocus autoComplete="off" onChange={(event) => setName(event.target.value)} /></QuickField>
  </QuickSheet>;
}

/** Mounted only while open, so it always starts from `initial`. */
export function NameSheet({ open, ...props }: Props) {
  return open ? <NameFields {...props} /> : null;
}
