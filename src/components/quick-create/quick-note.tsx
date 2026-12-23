"use client";
import { navigationBlocked } from "@/hooks/use-unsaved-changes-guard";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { savePersonNote, saveNoteDoc, type NoteDoc } from "@/lib/quick-note";
import { QuickField, QuickSheet } from "./quick-form";

/**
 * Note (navigation reference `form()`): a title and the text. On its own it is a new Doc through the Docs service (create, then its first page's content); linked to a
 * person it is a CRM note on that person's record (`POST .../crm/notes`, notes:write), the title as its first line.
 */
export function QuickNote({ tenantId, ministryName, canLinkPerson, onClose }: { tenantId: string; ministryName?: string; canLinkPerson: boolean; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const [person, setPerson] = useState<PickerItem | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  // The doc a first try already created: a retry writes the text into it.
  const doc = useRef<NoteDoc | null>(null);
  // Once a doc exists the note is that doc's: no linking it to a person any more.
  const [hasDoc, setHasDoc] = useState(false), [maybeSaved, setMaybeSaved] = useState(false);
  const editorUrl = (id: string) => `/workspaces/${tenantId}/docs/${id}`;
  async function submit(form: FormData, openEditor = false) {
    const title = String(form.get("title") ?? "").trim(), text = String(form.get("text") ?? "").trim();
    setBusy(true); setError(""); setMaybeSaved(false);
    if (person) {
      const result = await savePersonNote(request, tenantId, person.id, `${title}\n\n${text}`.trim());
      setBusy(false);
      if (!result.ok) {
        setMaybeSaved(result.maybeSaved);
        setError(result.maybeSaved ? t("noteMaybeOnPerson", { name: person.label }) : result.error); return;
      }
      notify.success(t("noteSavedOnPerson", { name: person.label })); onClose(); router.refresh(); return;
    }
    const saved = await saveNoteDoc(request, tenantId, { title, text }, doc.current);
    doc.current = saved.doc;
    setHasDoc(saved.doc !== null);
    setBusy(false);
    // The sheet stays open with what was typed, so nothing is lost.
    if (!saved.ok) {
      setMaybeSaved(saved.maybeSaved === true);
      setError(saved.maybeSaved ? t("noteMaybeSaved") : saved.doc ? `${t("noteWithoutText")} ${saved.error}` : saved.error);
      if (saved.doc) router.refresh(); return;
    }
    const url = editorUrl(saved.doc.id);
    onClose();
    if (openEditor) { if (!navigationBlocked(url)) router.push(url); return; }
    notify.success(t("noteSaved"), { action: { label: t("open"), onClick: () => { if (!navigationBlocked(url)) router.push(url); } } }); router.refresh();
  }
  function openInEditor(button: HTMLButtonElement) {
    const form = button.form;
    if (form?.reportValidity()) void submit(new FormData(form), true);
  }
  return <QuickSheet formId="note" context={ministryName && t("noteContext", { name: ministryName })} secondary={person && !hasDoc ? null : <Button type="button" variant="outline" className="h-12 w-full rounded-[13px] text-sm font-semibold" disabled={busy} onClick={(event) => openInEditor(event.currentTarget)}>{t("openEditor")}</Button>}
    title={t("noteTitle")} submitLabel={t("saveNote")} busyLabel={tasks("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    <QuickField id="qn-title" label={t("title")}><Input id="qn-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <QuickField id="qn-text" label={t("note")}><Textarea id="qn-text" name="text" required maxLength={5000} /></QuickField>
    {maybeSaved && <Link href={person ? `/workspaces/${tenantId}/crm/people/${person.id}` : `/workspaces/${tenantId}/docs`} onClick={onClose} className="text-primary flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{person ? t("openPerson", { name: person.label }) : t("openDocs")}</Link>}
    {canLinkPerson && !hasDoc && <QuickField id="qn-link" label={t("linkTo")} optional={t("optional")}>
      <div className="flex h-12 items-center gap-2 rounded-[12px] border bg-[var(--hv-field)] px-3">
        <UserRound className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <span id="qn-link" className={person ? "min-w-0 flex-1 truncate text-sm" : "text-muted-foreground min-w-0 flex-1 truncate text-sm"}>{person?.label ?? t("noLink")}</span>
        <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={person ? [person.id] : []} title={t("choosePersonTitle")}
          placeholder={tasks("searchPeople")} emptyLabel={tasks("noRecordsFound")} align="end"
          trigger={<Button type="button" size="sm" variant="ghost" className="h-11 text-xs">{person ? tasks("change") : tasks("choose")}</Button>} onSelect={(item) => { setPerson(item); }} />
        {person && <Button type="button" size="icon" variant="ghost" className="size-11" aria-label={t("removePerson")} onClick={() => setPerson(null)}><X aria-hidden="true" /></Button>}
      </div>
    </QuickField>}
  </QuickSheet>;
}
