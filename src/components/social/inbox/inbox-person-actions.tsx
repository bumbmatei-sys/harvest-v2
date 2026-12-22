"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RecordPicker } from "@/components/crm/record-picker";
import { QuickField } from "@/components/quick-create/quick-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

/** The person a conversation is linked to: see them, choose another, or remove the link. Only the link is stored; nothing from the conversation enters People. */
export function LinkPersonDialog({ tenantId, contactId, busy, onLink, onClose }: { tenantId: string; contactId: string | null; busy: boolean; onLink: (contactId: string | null) => void; onClose: () => void }) {
  const t = useTranslations("SocialInbox"), tasks = useTranslations("Tasks"), request = useRequest();
  const [known, setKnown] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!contactId) return;
    let live = true;
    void request<{ name: string }>(`/api/workspaces/${tenantId}/contacts/${contactId}`, { method: "GET" }).then((result) => { if (live && result.ok) setKnown({ id: contactId, name: result.data.name }); });
    return () => { live = false; };
  }, [request, tenantId, contactId]);
  const name = contactId && known?.id === contactId ? known.name : null;
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-[420px]" data-testid="link-person">
      <DialogHeader><DialogTitle>{t("person.title")}</DialogTitle><DialogDescription>{t("person.help")}</DialogDescription></DialogHeader>
      {contactId && <Link href={`/workspaces/${tenantId}/crm/people/${contactId}`} prefetch={false} className="flex min-h-11 items-center truncate text-sm font-medium underline underline-offset-4">{name ?? t("person.open")}</Link>}
      <DialogFooter className="gap-2">
        {contactId && <Button type="button" variant="ghost" className="min-h-11 text-destructive hover:text-destructive sm:me-auto" disabled={busy} onClick={() => onLink(null)}>{t("person.remove")}</Button>}
        <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={contactId ? [contactId] : []} align="end"
          title={t("person.title")} placeholder={tasks("searchPeople")} emptyLabel={tasks("noRecordsFound")}
          trigger={<Button type="button" className="min-h-11" disabled={busy}>{contactId ? t("person.change") : t("person.choose")}</Button>} onSelect={(item) => { onLink(item.id); }} />
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** A task made from a conversation, through the inbox's own follow-up route (it links the conversation's person and records that a task was made). */
export function ConversationTaskDialog({ tenantId, me, create, onClose }: { tenantId: string; me: string; /** Returns the refusal, or null once saved. */ create: (task: { title: string; dueAt?: string; assigneeUserId: string | null }) => Promise<string | null>; onClose: () => void }) {
  const t = useTranslations("SocialInbox"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void request<{ members: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/crm/tasks?assignee=any`, { method: "GET" }).then((result) => { if (live && result.ok) setMembers(result.data.members); });
    return () => { live = false; };
  }, [request, tenantId]);
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget), due = String(form.get("due") ?? "");
    const refused = await create({ title: String(form.get("title") ?? "").trim(), ...(due ? { dueAt: due } : {}), assigneeUserId: String(form.get("owner") ?? "") || null });
    setBusy(false);
    if (refused) { setError(refused); return; }
    notify.success(t("task.saved"), { action: { label: t("task.view"), onClick: () => router.push(`/workspaces/${tenantId}/crm/tasks?assignee=any`) } });
    onClose();
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[420px]" data-testid="conversation-task">
      <DialogHeader><DialogTitle>{t("task.title")}</DialogTitle><DialogDescription>{t("task.help")}</DialogDescription></DialogHeader>
      <form onSubmit={submit} className="flex flex-col gap-4 [&_input]:h-11 [&_select]:h-11">
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <QuickField id="ct-title" label={tasks("title")}><Input id="ct-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
        <QuickField id="ct-due" label={tasks("due")}><Input id="ct-due" name="due" type="datetime-local" /></QuickField>
        <QuickField id="ct-owner" label={tasks("assignee")}>
          <NativeSelect id="ct-owner" name="owner" key={members.length} defaultValue={members.some((member) => member.id === me) ? me : ""} className="w-full">
            <NativeSelectOption value="">{tasks("unassigned")}</NativeSelectOption>
            {members.map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.id === me ? tasks("meNamed", { name: member.name }) : member.name}</NativeSelectOption>)}
          </NativeSelect></QuickField>
        <DialogFooter><Button type="submit" className="min-h-11" disabled={busy}>{busy ? tasks("saving") : tasks("createTask")}</Button></DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
