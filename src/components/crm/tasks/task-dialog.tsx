"use client";
import { useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Building2, ChevronRight, Kanban, Pencil, Plus, UserRound, X } from "lucide-react";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { mergedHistoryState } from "@/lib/back-layers";
import { instantToZoned, zonedToInstant, taskPriorities, taskRepeats, type TaskPriority, type TaskRepeat } from "@/lib/crm-tasks";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { PhoneSheet, PhoneSheetClose, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { RecordPicker } from "../record-picker";
import { notify } from "@/lib/toast";
import { useTaskUndo } from "@/components/crm/tasks/use-task-undo";
import { useCrmRequest } from "../request";
import { SubtaskFields, SubtaskTicks, useTaskDetail, type Subtask } from "@/components/crm/tasks/task-subtasks";
import { useOrganizationsOn } from "@/components/crm/people-features";
import { QuickNewTask } from "@/components/quick-create/quick-new-task";
import { readAgainIfReachable } from "@/hooks/use-once";

export type Relation = { id: string; label: string } | null;
export type EditableTask = { id: string; version: number; title: string; body: string; priority: TaskPriority; dueAt: Date | string | null; assigneeUserId: string | null;
  contact: Relation; company: Relation; deal: Relation; projectId?: string | null };

/** What the phone row's task sheet shows and does (navigation reference, `taskDetail()`). */
export type TaskSheetInfo = { done: boolean; busy: boolean; line: string; links: readonly { href: string; label: string; kind: "person" | "company" | "deal" }[]; onToggle: () => void };
const sheetLink = { person: UserRound, company: Building2, deal: Kanban } as const;
const sheetButton = "h-12 rounded-[13px] text-sm font-semibold";

/**
 * Create or edit a task. From a record page the record is pre-linked (and kept);
 * from the Tasks page a person and/or company can be picked, or none for a personal task.
 */
export function TaskDialog({ tenantId, members, currentUserId, task: listed = null, contact = null, company = null, deal = null, variant = "default", compact = false, phoneTrigger = false, rowCover = false, sheet, readOnly = false, deepLink = false, listId }: {
  tenantId: string; members: { id: string; name: string }[]; currentUserId: string; task?: EditableTask | null;
  contact?: Relation; company?: Relation; deal?: Relation; variant?: "default" | "outline" | "ghost"; compact?: boolean; /** On the phone list, a round add button (prototype) replaces the text button. */ phoneTrigger?: boolean;
  /** On the phone list, an edit task's row opens it (prototype) instead of the pencil button; the row's `li` must be `relative`. */ rowCover?: boolean;
  /** With `rowCover`: the row opens the task sheet (complete, edit, close) before the edit form. */ sheet?: TaskSheetInfo;
  /** A member without tasks:write: only the sheet, with Close. */ readOnly?: boolean;
  /** Opened by its address (a notification): the form is up at once and there is no button. */ deepLink?: boolean;
  /** The list whose tasks are on screen: a new task starts in it. */ listId?: string;
}) {
  const t = useTranslations("Tasks"), quick = useTranslations("QuickCreate");
  // What this form last saved. The list behind it refreshes a moment later, so until then the form reads this: opened again, it shows the saved
  // values and saves under the saved version. A change by someone else carries a higher version than either, so it is still refused.
  const [saved, setSaved] = useState<EditableTask | null>(null);
  const task = listed && saved && saved.id === listed.id && saved.version > listed.version ? saved : listed;
  const timeZone = useMinistryTimeZone();
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const { remove } = useTaskUndo(tenantId);
  const initial = () => ({ contact: task?.contact ?? contact, company: task?.company ?? company, deal: task?.deal ?? deal });
  const organizations = useOrganizationsOn();
  const [open, setOpen] = useState(deepLink), [busy, setBusy] = useState(false), [error, setError] = useState(""), [links, setLinks] = useState(initial);
  const [stale, setStale] = useState(false), [peek, setPeek] = useState(false);
  // The checklist and the repeat are read when the sheet or the form opens. `edited` is null until the person changes them, so an untouched
  // form never writes them back.
  const { detail, failed, reload, setDetail } = useTaskDetail(tenantId, task?.id ?? null, open || peek);
  const [edited, setEdited] = useState<Subtask[] | null>(null), [picked, setPicked] = useState<TaskRepeat | null>(null);
  // The lists a task can be moved between, read when the edit form opens.
  const [lists, setLists] = useState<{ id: string; name: string }[]>([]), [list, setList] = useState<string | null>(null);
  const editing = open && !!task;
  useEffect(() => {
    if (!editing) return;
    let live = true;
    void crmRequest(`/api/workspaces/${tenantId}/crm/task-projects`, { method: "GET" }).then((result) => { if (live && result.ok) setLists((result.data as { projects: { id: string; name: string }[] }).projects); });
    return () => { live = false; };
  }, [editing, tenantId, crmRequest]);
  const current = task?.projectId ?? "";
  const subtasks = edited ?? (task ? detail?.subtasks ?? null : []), repeat = picked ?? (task ? detail?.repeat ?? null : "none");
  // Only the plain "Add task" of the Tasks page answers the phone create menu (`?create=task`), never an edit or a record's own tasks panel.
  useCreateIntent("task", () => change(true), !task && !contact && !company && !deal);
  // Where the new-task form was opened from, so closing it goes back there.
  const opener = useRef<HTMLElement | null>(null);
  function change(value: boolean) {
    if (busy) return;
    if (value && !task) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(value);
    // Closed, the address no longer asks for the task, so a reload does not open it again.
    if (!value && deepLink) { const url = new URL(window.location.href); url.searchParams.delete("task"); window.history.replaceState(mergedHistoryState(window.history.state), "", url); }
    if (value) { setError(""); setStale(false); setLinks(initial()); setEdited(null); setPicked(null); setList(null); }
  }
  async function submit(form: FormData) {
    setError("");
    if (!task) return;
    // The day and the time are two fields over one due moment; a day with no time is 09:00, as on a new task.
    const day = String(form.get("date") ?? ""), time = String(form.get("time") ?? "");
    // Said here, in words: a time alone would be dropped, and a repeating task needs the day it repeats from.
    if (!day && repeat && repeat !== "none") { setError(t("repeatNeedsDay")); return; }
    if (!day && time) { setError(t("timeNeedsDay")); return; }
    const body = {
      title: String(form.get("title") ?? "").trim(), body: String(form.get("body") ?? ""), priority: String(form.get("priority") ?? "none"),
      dueAt: day ? `${day}T${time || "09:00"}` : "", assigneeUserId: String(form.get("assignee") ?? ""),
      contactId: links.contact?.id ?? null, companyId: links.company?.id ?? null, opportunityId: links.deal?.id ?? null,
      ...(picked ? { repeat: picked } : {}),
      ...(list !== null && list !== current ? { projectId: list || null } : {}),
      // The checklist and repeat came from their own read: save under the older of the two versions, so a change in between is refused, not overwritten.
      // The whole list is sent, only when it was changed.
      ...(edited && detail ? { subtasks: edited.filter((item) => item.title.trim()).map((item) => ({ ...(item.id ? { id: item.id } : {}), title: item.title.trim(), done: item.done })) } : {}),
    };
    setBusy(true);
    const result = await crmRequest(`/api/workspaces/${tenantId}/crm/tasks/${task.id}`, { method: "PATCH", body: { ...body, version: (picked || edited) && detail ? Math.min(task.version, detail.version) : task.version } });
    setBusy(false);
    if (!result.ok) { setError(result.error); setStale(result.details?.reason === "stale"); return; }
    const { noNext } = result.data as { noNext?: "project" | "column" };
    if (noNext) notify.info(t(noNext === "column" ? "completedNoNextColumn" : "completedNoNext"));
    setSaved({ id: task.id, version: (result.data as { version: number }).version, title: body.title, body: body.body, priority: body.priority as TaskPriority,
      dueAt: body.dueAt ? zonedToInstant(body.dueAt, timeZone) : null, assigneeUserId: body.assigneeUserId || null, projectId: list ?? task.projectId, contact: links.contact, company: links.company, deal: links.deal });
    setOpen(false); router.refresh();
  }
  async function destroy() {
    if (!task) return;
    setBusy(true); setError("");
    const refused = await remove(task);
    setBusy(false);
    if (!refused) { setOpen(false); setPeek(false); return; }
    setError(refused.error); setStale(refused.details?.reason === "stale"); setPeek(false); setOpen(true);
  }
  const picker = (kind: "contact" | "company", value: Relation) => {
    const label = kind === "contact" ? t("person") : t("company");
    // With Organizations off the form offers none: a link already there is shown, read-only, and saved as it is.
    if (kind === "company" && !organizations) return value && <div data-form-row="" className="flex min-h-9 items-center gap-2 rounded-md border px-2 max-lg:min-h-11"><Building2 className="size-4 text-muted-foreground" aria-hidden="true" /><span className="min-w-0 flex-1 truncate text-sm">{value.label}</span></div>;
    return <div data-form-row="" className="flex min-h-9 items-center gap-2 rounded-md border px-2 max-lg:min-h-11">
      {kind === "contact" ? <UserRound className="size-4 text-muted-foreground" aria-hidden="true" /> : <Building2 className="size-4 text-muted-foreground" aria-hidden="true" />}
      <span className={value ? "min-w-0 flex-1 truncate text-sm" : "min-w-0 flex-1 truncate text-sm text-muted-foreground"}>{value?.label ?? (kind === "contact" ? t("noPerson") : t("noCompany"))}</span>
      <RecordPicker endpoint={`/api/workspaces/${tenantId}/${kind === "contact" ? "contacts" : "companies"}`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={value ? [value.id] : []}
        title={t("chooseRecord", { kind: label })} placeholder={kind === "contact" ? t("searchPeople") : t("searchCompanies")} emptyLabel={t("noRecordsFound")} align="end"
        trigger={<Button type="button" size="sm" variant="ghost" className="h-7 text-xs max-lg:h-11" aria-label={value ? t("changeRecord", { kind: label }) : t("chooseRecord", { kind: label })}>{value ? t("change") : t("choose")}</Button>}
        onSelect={(item) => { setLinks((current) => ({ ...current, [kind]: { id: item.id, label: item.label } })); }} />
      {value && <Button type="button" size="icon-sm" variant="ghost" className="max-lg:size-11" aria-label={t("removeRecord", { kind: label })} onClick={() => setLinks((current) => ({ ...current, [kind]: null }))}><X aria-hidden="true" /></Button>}
    </div>;
  };
  const due = task?.dueAt ? instantToZoned(new Date(task.dueAt), timeZone) : "";
  const title = t("editTask");
  const peekSheet = rowCover && task && sheet ?     <PhoneSheet open={peek} onOpenChange={(value) => { setPeek(value); if (value) setError(""); }}>
      <PhoneSheetTrigger asChild><button type="button" data-task-row-open aria-label={t("openTaskNamed", { task: task.title })} className="absolute inset-0 hidden rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring phone-list:block" /></PhoneSheetTrigger>
      <PhoneSheetContent data-discard-guard="" title={t("task")} closeLabel={t("close")} data-task-sheet="" className="overflow-y-auto">
        <p className="text-lg font-semibold tracking-tight [overflow-wrap:anywhere]">{task.title}</p>
        {sheet.line && <p data-task-sheet-line="" className="mt-2 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{sheet.line}</p>}
        {task.body && <p className="mt-3 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{task.body}</p>}
        {(failed || error) && <Alert variant="destructive" role="alert" className="mt-3"><AlertDescription>{error || failed}</AlertDescription></Alert>}
        {detail && detail.subtasks.length > 0 && <SubtaskTicks tenantId={tenantId} taskId={task.id} detail={detail} writable={!readOnly}
          onSaved={(version, list) => { setError(""); setDetail((current) => current && { ...current, version, subtasks: list }); }}
          onRefused={(message) => { setError(message); void reload(); void readAgainIfReachable(() => router.refresh()); }} />}
        {sheet.links.length > 0 && <div role="list" className="mt-3 divide-y">{sheet.links.map((link) => { const Icon = sheetLink[link.kind]; return <div role="listitem" key={link.href}>
          <Link href={link.href} className="flex min-h-14 items-center gap-3 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{link.label}</span><span className="block text-xs text-muted-foreground">{t(link.kind === "person" ? "person" : link.kind === "company" ? "company" : "deal")}</span></span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Link></div>; })}</div>}
        <div className="mt-5 flex flex-col gap-3">
          {!readOnly && <PhoneSheetClose asChild><Button type="button" size="lg" disabled={sheet.busy} onClick={sheet.onToggle} className={sheetButton}>{sheet.done ? t("markIncomplete") : t("completeAction")}</Button></PhoneSheetClose>}
          {!readOnly && <Button type="button" size="lg" variant="secondary" className={`${sheetButton} border`} onClick={() => { setPeek(false); change(true); }}>{t("editTask")}</Button>}
          {!readOnly && <Button type="button" size="lg" variant="ghost" disabled={busy} onClick={() => void destroy()} className={`${sheetButton} text-destructive hover:text-destructive`}>{t("deleteTask")}</Button>}
        </div>
      </PhoneSheetContent>
    </PhoneSheet> : null;
  if (readOnly) return peekSheet;
  if (!task) return <>
    <Button type="button" size="responsive" variant={variant} aria-haspopup="dialog" className={phoneTrigger ? "phone-list:hidden" : undefined} onClick={() => change(true)}><Plus aria-hidden="true" />{compact ? t("add") : t("addTask")}</Button>
    {phoneTrigger && <PhoneRoundButton label={t("addTask")} data-list-add aria-haspopup="dialog" className="hidden phone-list:inline-flex" onClick={() => change(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>}
    {open && <QuickNewTask tenantId={tenantId} links={initial()} listId={listId} onClose={() => { setOpen(false); const from = opener.current; requestAnimationFrame(() => { if (from?.isConnected) from.focus(); }); }} />}
  </>;
  return <>
    {!deepLink && <Button type="button" size="icon-sm" variant="ghost" aria-haspopup="dialog" aria-label={t("editTaskNamed", { task: task.title })} className={rowCover ? "phone-list:hidden" : undefined} onClick={() => change(true)}><Pencil aria-hidden="true" /></Button>}
    {peekSheet}
    {open && <QuickSheet formId="task-edit" title={title} submitLabel={t("saveTask")} busyLabel={t("saving")} busy={busy} error="" onClose={() => change(false)} onSubmit={(form) => void submit(form)}
      secondary={<Button type="button" variant="ghost" disabled={busy} onClick={() => void destroy()} className="min-h-11 text-destructive hover:text-destructive">{t("deleteTask")}</Button>}>
      <div className="flex flex-col gap-[15px]" data-task-form="">
        {error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-2">{error}{stale && <Button type="button" size="sm" variant="outline" className="min-h-11" onClick={() => { setOpen(false); router.refresh(); }}>{t("reload")}</Button>}</AlertDescription></Alert>}
        <QuickField id="task-title" label={t("title")}><Input id="task-title" name="title" required maxLength={200} defaultValue={task.title} /></QuickField>
        <div className="grid grid-cols-2 gap-[10px]">
          <QuickField id="task-due" label={quick("due")} optional={timeZone === "UTC" ? t("utc") : undefined}><DatePicker id="task-due" name="date" defaultValue={due.split("T")[0] ?? ""} required={!!repeat && repeat !== "none"} /></QuickField>
          <QuickField id="task-time" label={quick("time")}><Input id="task-time" name="time" type="time" defaultValue={due.split("T")[1] ?? ""} /></QuickField>
        </div>
        <QuickField id="task-priority" label={t("priority")}><NativeSelect id="task-priority" name="priority" defaultValue={task.priority} className="w-full">
          {taskPriorities.map((value) => <NativeSelectOption key={value} value={value}>{t(`priorities.${value}`)}</NativeSelectOption>)}
        </NativeSelect></QuickField>
        {/* A finished task has no next time. */}
        {detail?.status !== "done" && <QuickField id="task-repeat" label={t("repeat")}><NativeSelect id="task-repeat" value={repeat ?? "none"} disabled={repeat === null} onChange={(event) => setPicked(event.target.value as TaskRepeat)} className="w-full">
          {taskRepeats.map((value) => <NativeSelectOption key={value} value={value}>{t(`repeats.${value}`)}</NativeSelectOption>)}
        </NativeSelect></QuickField>}
        {/* A task of a list that is not offered here (an archived one) stays where it is. */}
        {lists.length > 0 && (!current || lists.some((item) => item.id === current)) && <QuickField id="task-list" label={quick("list")}><NativeSelect id="task-list" value={list ?? current} onChange={(event) => setList(event.target.value)} className="w-full">
          <NativeSelectOption value="">{quick("noList")}</NativeSelectOption>{lists.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}
        </NativeSelect></QuickField>}
        <QuickField id="task-assignee" label={t("assignee")}><NativeSelect id="task-assignee" name="assignee" defaultValue={task.assigneeUserId ?? ""} className="w-full">
          <NativeSelectOption value="">{t("unassigned")}</NativeSelectOption>
          {members.map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.id === currentUserId ? t("meNamed", { name: member.name }) : member.name}</NativeSelectOption>)}
        </NativeSelect></QuickField>
        <QuickField id="task-body" label={t("details")} optional={t("optional")}><Textarea id="task-body" name="body" maxLength={5000} defaultValue={task.body} className="min-h-20" /></QuickField>
        {subtasks && <SubtaskFields value={subtasks} onChange={setEdited} />}
        {failed && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-2">{failed}<Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>{t("reload")}</Button></AlertDescription></Alert>}
        <fieldset className="space-y-2"><legend className="mb-2 text-xs font-medium text-muted-foreground">{t("linkedTo")}</legend>
          {links.deal && <div data-form-row="" className="flex min-h-11 items-center gap-2 rounded-[12px] border px-3 text-sm"><Kanban className="size-4 text-muted-foreground" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{links.deal.label}</span>
            <Button type="button" size="icon" variant="ghost" className="size-11" aria-label={t("removeRecord", { kind: t("deal") })} onClick={() => setLinks((current) => ({ ...current, deal: null }))}><X aria-hidden="true" /></Button></div>}
          {picker("contact", links.contact)}{picker("company", links.company)}
          <p className="text-xs text-muted-foreground">{t("linkedToHelp")}</p>
        </fieldset>
      </div>
    </QuickSheet>}
  </>;
}
