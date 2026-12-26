/** Derived from Shadcn UI Kit item list-block4 (premium), registry retrieved 2026-11-28, approved 2026-11-27 (newsletter review; reused for Harvest Mobile M4 row 27). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRecord } from "./record-context";
import { ChangedMeanwhile } from "./changed-meanwhile";
import { LeaveGuard } from "@/components/leave-guard";

/**
 * Twenty-style inline cell: a labelled value that becomes an input in place.
 * Enter, Tab and blur save; Escape cancels (Twenty saves on Escape too — Harvest
 * treats it as a safe way out). Multiline values save with Ctrl/Cmd+Enter or blur.
 */
export function InlineField({ field, label, icon, value, type = "text", multiline = false, maxLength, href, placeholder, validate, required = false, hideLabel = false, emptyLabel, onSave, display, description, copyLabel }: {
  field: string; label: string; icon?: React.ReactNode; value: string; type?: "text" | "email" | "tel" | "url" | "number" | "date";
  /** Custom fields save through their own endpoint; built-ins use the record PATCH. */
  onSave?: (value: string) => Promise<string | null>; display?: (value: string) => string; description?: string;
  /** Adds a copy button beside a linked value; the text is the accessible name (for example "Copy email address"). */
  copyLabel?: string;
  multiline?: boolean; maxLength: number; href?: string; placeholder?: string; required?: boolean; hideLabel?: boolean; emptyLabel?: string;
  validate?: (value: string) => string | null;
}) {
  const t = useTranslations("Crm");
  const { save, writable } = useRecord();
  const id = useId();
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState(value), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [shown, setShown] = useState(value), [base, setBase] = useState(value);
  // Enter disables the input, which blurs it; one save must not become two requests.
  const pending = useRef(false);
  // Someone else's value that arrived over an open edit: the typed words are not saved over it until the person says so.
  const [clashed, setClashed] = useState(false);
  // Adopt fresh server values (after a refresh or another tab's change).
  if (value !== base) { setBase(value); setShown(value); // The read-back of this field's own save brings what it already shows: that is nobody else's change.
    if (editing && value.trim() !== shown.trim() && value.trim() !== draft.trim()) { setClashed(true); setError(""); } }
  function start() { if (!writable) return; setDraft(shown); setError(""); setClashed(false); setEditing(true); }
  function close() { setEditing(false); setError(""); setClashed(false); setDraft(shown); }
  async function commit(chosen = false) {
    if (pending.current || (clashed && !chosen)) return;
    const next = draft.trim();
    if (next === shown.trim()) { setEditing(false); setError(""); setClashed(false); return; }
    if (required && !next) { setError(t("thisFieldIsRequired")); return; }
    const problem = validate?.(next);
    if (problem) { setError(problem); return; }
    pending.current = true; setBusy(true);
    const failure = onSave ? await onSave(next) : await save({ [field]: next });
    pending.current = false; setBusy(false);
    if (failure) { setError(failure); return; }
    setShown(next); setEditing(false); setClashed(false);
  }
  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.key === "Escape") { event.preventDefault(); close(); }
    if (event.key === "Enter" && (!multiline || event.metaKey || event.ctrlKey)) { event.preventDefault(); void commit(true); }
  }
  const empty = !shown.trim();
  // The accessible name always matches the visible text (WCAG 2.5.3).
  // An empty value that can be filled invites it; one that cannot says so.
  const visible = empty ? (emptyLabel ?? t(writable ? "add" : "empty")) : display ? display(shown) : shown;
  // Phone record pages (M4, prototype `.pm-kv`): a 44px row with the label left, the value right and a hairline under it.
  return <div data-record-row="" data-record-field={field} className={cn("group/field grid items-center gap-x-3", hideLabel ? "grid-cols-1" : "grid-cols-[minmax(0,auto)_minmax(0,1fr)]",
    // An email is too long to share a phone row with its label and two buttons: the label sits above it and it keeps to one line.
    type === "email" && !empty && "phone-page:grid-cols-1 phone-page:[&_label]:min-h-0 phone-page:[&_label]:pt-2")}>
    <label htmlFor={editing ? id : undefined} title={description || undefined} className={cn("flex min-h-8 items-center gap-2 text-xs text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0 phone-page:min-h-11 phone-page:[&_svg]:hidden", hideLabel && "sr-only")}>{icon}<span className="truncate">{label}</span>{required && <span aria-hidden="true" className="text-destructive">{t("requiredMark")}</span>}</label>
    {/* The values end on one line at the card's right edge (their own padding is pulled out). */}
    <div className={cn("min-w-0", !editing && (hideLabel ? "-mx-2" : "-mr-2"), !editing && type === "email" && "phone-page:-ml-2")}>
      {editing ? <div className="space-y-1">
        {multiline
          ? <Textarea id={id} autoFocus value={draft} maxLength={maxLength} disabled={busy} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : `${id}-hint`} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown} onBlur={() => void commit()} className="min-h-24 text-sm" />
          : <Input id={id} autoFocus type={type} value={draft} maxLength={maxLength} disabled={busy} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined} onChange={(event) => setDraft(event.target.value)} onKeyDown={onKeyDown} onBlur={() => void commit()} className="h-8 text-sm phone-page:h-11 phone-page:text-base" placeholder={placeholder} />}
        {multiline && !error && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{t("saveWithCtrlEnter")}</p>}
        {busy && <p role="status" className="text-xs text-muted-foreground">{t("saving")}</p>}
        {error && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{error}</p>}
        {clashed && <LeaveGuard dirty />}
        {clashed && !busy && <ChangedMeanwhile theirs={display && shown ? display(shown) : shown} onMine={() => void commit(true)} onTheirs={close} />}
      </div> : href && !empty ? <div className={cn("flex min-h-8 min-w-0 items-center justify-end gap-1 phone-page:min-h-11", type === "email" && "phone-page:justify-between")}>
        <a href={href} className="min-w-0 rounded-sm px-2 py-1 text-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none" rel="noreferrer" target={href.startsWith("http") ? "_blank" : undefined}><span className="block truncate">{shown}</span></a>
        {(writable || copyLabel) && <span className="flex shrink-0 items-center [&>button+button]:-ml-3">
          {copyLabel && <CopyButton value={shown} label={copyLabel} />}
          {writable && <Button type="button" variant="ghost" size="icon-sm" onClick={start} aria-label={t("editField", { field: label })} className="opacity-0 transition-opacity group-hover/field:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 phone-page:size-11 phone-page:opacity-100"><Pencil aria-hidden="true" /></Button>}</span>}
      </div> : writable ? <button type="button" onClick={start} aria-label={t("editFieldValue", { field: label, value: visible })}
        className={cn("flex min-h-8 w-full items-start rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none phone-page:min-h-11 phone-page:items-center", multiline ? "whitespace-pre-wrap break-words" : "truncate", !hideLabel && "justify-end text-right", empty && "text-muted-foreground")}>
        {multiline ? visible : <span className="min-w-0 truncate">{visible}</span>}
      </button> : <p className={cn("flex min-h-8 items-center px-2 py-1.5 text-sm phone-page:min-h-11", multiline ? "whitespace-pre-wrap break-words" : "truncate", !hideLabel && "justify-end text-right", empty && "text-muted-foreground")}>{multiline ? visible : <span className="min-w-0 truncate">{visible}</span>}</p>}
    </div>
  </div>;
}
