"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { QuickField, QuickSheet } from "./quick-form";

const paragraph = (line: string) => line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" };

/**
 * Note (navigation reference `form()`): a title and the text. On its own it is a new Doc through the Docs service (create, then its first page's content); linked to a
 * person it is a CRM note on that person's record (`POST .../crm/notes`, notes:write), the title as its first line.
 */
export function QuickNote({ tenantId, canLinkPerson, person: preset, onClose }: { tenantId: string; canLinkPerson: boolean; /** The People sheet's Add note fills the person in. */ person?: PickerItem; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const [person, setPerson] = useState<PickerItem | null>(preset ?? null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(form: FormData) {
    const title = String(form.get("title") ?? "").trim(), text = String(form.get("text") ?? "").trim();
    setBusy(true); setError("");
    if (person) {
      const result = await request(`/api/workspaces/${tenantId}/crm/notes`, { method: "POST", body: { target: "person", targetId: person.id, body: `${title}\n\n${text}`.trim() } });
      setBusy(false);
      if (!result.ok) { setError(result.error); return; }
      notify.success(t("noteSavedOnPerson", { name: person.label })); onClose(); router.refresh(); return;
    }
    const created = await request<{ id: string; pageId: string }>(`/api/workspaces/${tenantId}/docs`, { method: "POST", body: { title } });
    if (!created.ok) { setBusy(false); setError(created.error); return; }
    const saved = await request(`/api/workspaces/${tenantId}/docs/${created.data.id}/pages/${created.data.pageId}`, { method: "PATCH", body: { version: 1, content: { type: "doc", content: text.split(/\r?\n/).map(paragraph) } } });
    setBusy(false);
    if (!saved.ok) { setError(`${t("noteWithoutText")} ${saved.error}`); router.refresh(); return; }
    notify.success(t("noteSaved")); onClose(); router.refresh();
  }
  return <QuickSheet formId="note" title={t("noteTitle")} submitLabel={t("saveNote")} busyLabel={tasks("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    <QuickField id="qn-title" label={t("title")}><Input id="qn-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <QuickField id="qn-text" label={t("note")}><Textarea id="qn-text" name="text" required maxLength={5000} className="min-h-28" /></QuickField>
    {canLinkPerson && <QuickField id="qn-link" label={t("linkTo")} optional={t("optional")}>
      <div className="flex h-11 items-center gap-2 rounded-md border px-3">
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
