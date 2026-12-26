"use client";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { useRecord } from "./record-context";
import { ChangedMeanwhile } from "./changed-meanwhile";
import { LeaveGuard } from "@/components/leave-guard";

/** The record name as an inline-editable page heading (Twenty's show-page title). */
export function RecordTitle({ field, value, label, maxLength, phoneProfile = false }: { field: string; value: string; label: string; maxLength: number; /** Shown large and centred on a phone (the record's phone profile, M4); the header pill then names the record kind. */ phoneProfile?: boolean }) {
  const t = useTranslations("Crm");
  const { save, writable } = useRecord();
  const [editing, setEditing] = useState(false), [draft, setDraft] = useState(value), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(value), [base, setBase] = useState(value);
  const pending = useRef(false), hint = useId();
  const [clashed, setClashed] = useState(false);
  if (value !== base) { setBase(value); setShown(value); if (editing && value !== shown && value !== draft.trim()) { setClashed(true); setError(""); } }
  function close() { setEditing(false); setDraft(shown); setError(""); setClashed(false); }
  async function commit(chosen = false) {
    if (pending.current || (clashed && !chosen)) return;
    const next = draft.trim();
    if (next === shown) { setEditing(false); setError(""); setClashed(false); return; }
    if (!next) { setError(t("thisFieldIsRequired")); return; }
    pending.current = true; setBusy(true);
    const failure = await save({ [field]: next });
    pending.current = false; setBusy(false);
    if (failure) { setError(failure); return; }
    setShown(next); setEditing(false); setError(""); setClashed(false);
  }
  return <div className="min-w-0">
    {editing ? <Input autoFocus aria-label={label} value={draft} maxLength={maxLength} disabled={busy} aria-invalid={!!error}
      onChange={(event) => setDraft(event.target.value)} onBlur={() => void commit()}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void commit(true); } if (event.key === "Escape") close(); }}
      className={cn("h-10 max-w-xl text-xl font-semibold md:text-xl", phoneProfile && "phone-page:h-11 phone-page:[text-align:inherit]")} />
      : <h1 data-phone-keep={phoneProfile ? "" : undefined} className={cn("break-words text-page-title leading-tight font-semibold tracking-tight", phoneProfile && "phone-page:text-xl")}>{writable
        ? <button type="button" onClick={() => { setDraft(shown); setClashed(false); setEditing(true); }} aria-describedby={hint} className={cn("-mx-1.5 rounded-md px-1.5 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", phoneProfile && "phone-page:min-h-11 phone-page:[text-align:inherit]")}>{shown}</button>
        : shown}</h1>}
    {writable && !editing && <span id={hint} className="sr-only">{t("editField", { field: label })}</span>}
    {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
    {editing && clashed && <LeaveGuard dirty />}
    {editing && clashed && !busy && <ChangedMeanwhile theirs={shown} onMine={() => void commit(true)} onTheirs={close} />}
  </div>;
}
