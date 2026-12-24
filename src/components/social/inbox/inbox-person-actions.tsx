"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RecordPicker } from "@/components/crm/record-picker";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { QuickField } from "@/components/quick-create/quick-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

/** The conversation's forms open in the shared bottom sheet on phones and in a dialog on wider screens. */
function Panel({ phone, title, help, testId, onClose, children }: { phone: boolean; title: string; help?: string; testId: string; onClose: () => void; children: React.ReactNode }) {
  const shell = useTranslations("ComponentsAppShell");
  const change = (open: boolean) => { if (!open) onClose(); };
  if (phone) return <PhoneSheet open onOpenChange={change}>
    <PhoneSheetContent title={title} closeLabel={shell("phoneBack")} className="overflow-y-auto" data-testid={testId}>
      {help && <p className="mb-3 text-sm text-muted-foreground">{help}</p>}{children}
    </PhoneSheetContent>
  </PhoneSheet>;
  return <Dialog open onOpenChange={change}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[420px]" data-testid={testId}>
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription className={help ? undefined : "sr-only"}>{help ?? title}</DialogDescription></DialogHeader>
      {children}
    </DialogContent>
  </Dialog>;
}

/** The person a conversation is linked to: see them, choose another, or remove the link. Only the link is stored; nothing from the conversation enters People. */
export function LinkPersonDialog({ phone, tenantId, contactId, busy, onLink, onClose }: { phone: boolean; tenantId: string; contactId: string | null; busy: boolean; onLink: (contactId: string | null) => void; onClose: () => void }) {
  const t = useTranslations("SocialInbox"), tasks = useTranslations("Tasks"), request = useRequest();
  const [known, setKnown] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!contactId) return;
    let live = true;
    void request<{ name: string }>(`/api/workspaces/${tenantId}/contacts/${contactId}`, { method: "GET" }).then((result) => { if (live && result.ok) setKnown({ id: contactId, name: result.data.name }); });
    return () => { live = false; };
  }, [request, tenantId, contactId]);
  const name = contactId && known?.id === contactId ? known.name : null;
  const [newName, setNewName] = useState<string | null>(null);
  async function createPerson(value: string) {
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/contacts`, { method: "POST", body: { name: value } });
    if (!result.ok) return result.error;
    onLink(result.data.id);
  }
  return <Panel phone={phone} title={t("person.title")} help={t("person.help")} testId="link-person" onClose={onClose}>
    {contactId && <Link href={`/workspaces/${tenantId}/crm/people/${contactId}`} prefetch={false} className="flex min-h-11 items-center truncate text-sm font-medium underline underline-offset-4">{name ?? t("person.open")}</Link>}
    <DialogFooter className="gap-2">
      {contactId && <Button type="button" variant="ghost" className="min-h-11 text-destructive hover:text-destructive sm:me-auto" disabled={busy} onClick={() => onLink(null)}>{t("person.remove")}</Button>}
      <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={contactId ? [contactId] : []} align="end"
        title={t("person.title")} placeholder={tasks("searchPeople")} emptyLabel={tasks("noRecordsFound")} createNew={{ label: t("person.new"), onSelect: setNewName }}
        trigger={<Button type="button" className="min-h-11" disabled={busy}>{contactId ? t("person.change") : t("person.choose")}</Button>} onSelect={(item) => { onLink(item.id); }} />
      <NameSheet open={newName !== null} onOpenChange={(open) => !open && setNewName(null)} title={t("person.new")} label={t("person.newName")} initial={newName ?? ""} maxLength={200} submitLabel={t("person.create")} onSubmit={createPerson} />
    </DialogFooter>
  </Panel>;
}

/** The project a conversation is linked to: open it, choose another, or remove the link. */
export function LinkProjectDialog({ phone, tenantId, campaignId, busy, onLink, onClose }: { phone: boolean; tenantId: string; campaignId: string | null; busy: boolean; onLink: (campaignId: string | null) => void; onClose: () => void }) {
  const t = useTranslations("SocialInbox"), request = useRequest();
  const [known, setKnown] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    if (!campaignId) return;
    let live = true;
    void request<{ name: string }>(`/api/workspaces/${tenantId}/campaigns/${campaignId}`, { method: "GET" }).then((result) => { if (live && result.ok) setKnown({ id: campaignId, name: result.data.name }); });
    return () => { live = false; };
  }, [request, tenantId, campaignId]);
  const name = campaignId && known?.id === campaignId ? known.name : null;
  const [newName, setNewName] = useState<string | null>(null);
  async function createProject(value: string) {
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/campaigns`, { method: "POST", body: { name: value, type: "custom_project" }, headers: { "Idempotency-Key": crypto.randomUUID() } });
    if (!result.ok) return result.error;
    onLink(result.data.id);
  }
  return <Panel phone={phone} title={t("project.title")} testId="link-project" onClose={onClose}>
    {campaignId && <Link href={`/workspaces/${tenantId}/campaigns/${campaignId}`} prefetch={false} className="flex min-h-11 items-center text-sm font-medium underline underline-offset-4"><span className="truncate">{name ?? t("project.open")}</span></Link>}
    <DialogFooter className="gap-2">
      {campaignId && <Button type="button" variant="ghost" className="min-h-11 text-destructive hover:text-destructive sm:me-auto" disabled={busy} onClick={() => onLink(null)}>{t("project.remove")}</Button>}
      <RecordPicker endpoint={`/api/workspaces/${tenantId}/campaigns/picker`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={campaignId ? [campaignId] : []} align="end"
        title={t("project.title")} placeholder={t("project.search")} emptyLabel={t("project.none")} createNew={{ label: t("project.new"), onSelect: setNewName }}
        trigger={<Button type="button" className="min-h-11" disabled={busy}>{campaignId ? t("project.change") : t("project.choose")}</Button>} onSelect={(item) => { onLink(item.id); }} />
      <NameSheet open={newName !== null} onOpenChange={(open) => !open && setNewName(null)} title={t("project.new")} label={t("project.newName")} initial={newName ?? ""} maxLength={200} submitLabel={t("project.create")} onSubmit={createProject} />
    </DialogFooter>
  </Panel>;
}

/** A task made from a conversation, through the inbox's own follow-up route (it links the conversation's person and records that a task was made). */
export function ConversationTaskDialog({ phone, tenantId, me, create, onClose }: { phone: boolean; tenantId: string; me: string; /** Returns the refusal, or null once saved. */ create: (task: { title: string; dueAt?: string; assigneeUserId: string | null }) => Promise<string | null>; onClose: () => void }) {
  const t = useTranslations("SocialInbox"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  // Null until loaded: saving waits for it, so the task is never left unassigned by accident.
  const [members, setMembers] = useState<{ id: string; name: string }[] | null>(null), [attempt, setAttempt] = useState(0), [loadError, setLoadError] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void request<{ members: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/crm/tasks?assignee=any`, { method: "GET" }).then((result) => { if (!live) return; if (result.ok) { setMembers(result.data.members); setLoadError(""); } else setLoadError(result.error); });
    return () => { live = false; };
  }, [request, tenantId, attempt]);
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const form = new FormData(event.currentTarget), due = String(form.get("due") ?? "");
    const refused = await create({ title: String(form.get("title") ?? "").trim(), ...(due ? { dueAt: due } : {}), assigneeUserId: String(form.get("owner") ?? "") || null });
    setBusy(false);
    if (refused) { setError(refused); return; }
    notify.success(t("task.saved"), { action: { label: t("task.view"), onClick: () => router.push(`/workspaces/${tenantId}/crm/tasks?assignee=any`) } });
    onClose();
  }
  return <Panel phone={phone} title={t("task.title")} help={t("task.help")} testId="conversation-task" onClose={() => { if (!busy) onClose(); }}>
    <form onSubmit={submit} className="flex flex-col gap-4 [&_input]:h-11 [&_select]:h-11">
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      {loadError && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-2">{loadError}
        <Button type="button" variant="outline" className="min-h-11" onClick={() => { setLoadError(""); setAttempt((value) => value + 1); }}>{t("retry")}</Button></AlertDescription></Alert>}
      <QuickField id="ct-title" label={tasks("title")}><Input id="ct-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
      <QuickField id="ct-due" label={tasks("due")}><Input id="ct-due" name="due" type="datetime-local" /></QuickField>
      <QuickField id="ct-owner" label={tasks("assignee")}>
        <NativeSelect id="ct-owner" name="owner" key={members?.length ?? -1} defaultValue={members?.some((member) => member.id === me) ? me : ""} className="w-full">
          <NativeSelectOption value="">{tasks("unassigned")}</NativeSelectOption>
          {members?.map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.id === me ? tasks("meNamed", { name: member.name }) : member.name}</NativeSelectOption>)}
        </NativeSelect></QuickField>
      <DialogFooter><Button type="submit" className="min-h-11" disabled={busy || members === null}>{busy ? tasks("saving") : tasks("createTask")}</Button></DialogFooter>
    </form>
  </Panel>;
}
