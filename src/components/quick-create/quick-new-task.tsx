"use client";
import { useEffect, useState } from "react";
import { Building2, Kanban, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { useOrganizationsOn } from "@/components/crm/people-features";
import { SubtaskFields, type Subtask } from "@/components/crm/tasks/task-subtasks";
import { taskRepeats, type TaskRepeat } from "@/lib/crm-tasks";
import { useRequest } from "@/hooks/use-request";
import { authClient } from "@/lib/auth-client";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickMore, QuickSheet } from "./quick-form";
import { useDraftSave } from "./use-draft-save";

const priorities = ["none", "low", "medium", "high"] as const;

/** The records a task made from a record's own page starts linked to. */
export type TaskLinks = { contact?: PickerItem | null; company?: PickerItem | null; deal?: PickerItem | null };

/**
 * New task: `POST .../crm/tasks`. The one form for adding a task, from Create, the Tasks page and a record's tasks: what most tasks need first, the rest
 * under More details. Editing an existing task keeps its own form (crm/tasks/task-dialog).
 */
export function QuickNewTask({ tenantId, links, listId, onClose }: { tenantId: string; links?: TaskLinks; /** The list the task starts in. */ listId?: string; onClose: () => void }) {
  const [list, setList] = useState(listId ?? "");
  const organizations = useOrganizationsOn();
  const [contact, setContact] = useState<PickerItem | null>(links?.contact ?? null), [company, setCompany] = useState<PickerItem | null>(links?.company ?? null), [deal, setDeal] = useState<PickerItem | null>(links?.deal ?? null);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]), [repeat, setRepeat] = useState<TaskRepeat>("none");
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest();
  const base = `/api/workspaces/${tenantId}/crm`;
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]), [projects, setProjects] = useState<{ id: string; name: string }[]>([]), [me, setMe] = useState<string | null>(null);
  // Null until the person picks, so "Me" is the default and a chosen "Unassigned" stays when the names arrive.
  const [owner, setOwner] = useState<string | null>(null);
  const state = useDraftSave({ savedText: t("taskAdded"), listUrl: `/workspaces/${tenantId}/crm/tasks`, onClose });
  useEffect(() => {
    let live = true;
    void request<{ members: { id: string; name: string }[] }>(`${base}/tasks?assignee=any`, { method: "GET" }).then((result) => { if (live && result.ok) setMembers(result.data.members); });
    void request<{ projects: { id: string; name: string }[] }>(`${base}/task-projects`, { method: "GET" }).then((result) => { if (live && result.ok) setProjects(result.data.projects); });
    void authClient.getSession().then((session) => { if (live) setMe(session.data?.user.id ?? ""); }, () => { if (live) setMe(""); });
    return () => { live = false; };
  }, [request, base]);
  function submit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const date = value("date");
    void state.save(() => request<{ id: string; version: number }>(`${base}/tasks`, { method: "POST", body: {
      title: value("title"), body: value("notes"), priority: value("priority") || "none", dueAt: date ? `${date}T${value("time") || "09:00"}` : null,
      assigneeUserId: value("owner") || null, projectId: list || null, contactId: contact?.id ?? null, companyId: company?.id ?? null, opportunityId: deal?.id ?? null,
      ...(repeat === "none" ? {} : { repeat }), ...(subtasks.some((item) => item.title.trim()) ? { subtasks: subtasks.map((item) => item.title.trim()).filter(Boolean) } : {}) } }), [], false);
  }
  // A linked record: its name with a remove button, or the search for one. Organizations are offered only where the ministry uses them.
  const linked = (kind: "contact" | "company", value: PickerItem | null, set: (next: PickerItem | null) => void) => {
    const label = tasks(kind === "contact" ? "person" : "company"), Icon = kind === "contact" ? UserRound : Building2;
    if (kind === "company" && !organizations && !value) return null;
    return <div className="flex min-h-12 items-center gap-2 rounded-[12px] border bg-[var(--hv-field)] px-3">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className={value ? "min-w-0 flex-1 truncate text-sm" : "min-w-0 flex-1 truncate text-sm text-muted-foreground"}>{value?.label ?? tasks(kind === "contact" ? "noPerson" : "noCompany")}</span>
      {(kind === "contact" || organizations) && <RecordPicker endpoint={`/api/workspaces/${tenantId}/${kind === "contact" ? "contacts" : "companies"}`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={value ? [value.id] : []}
        title={tasks("chooseRecord", { kind: label })} placeholder={tasks(kind === "contact" ? "searchPeople" : "searchCompanies")} emptyLabel={tasks("noRecordsFound")} align="end"
        trigger={<Button type="button" size="sm" variant="ghost" className="min-h-11" aria-label={tasks(value ? "changeRecord" : "chooseRecord", { kind: label })}>{tasks(value ? "change" : "choose")}</Button>}
        onSelect={(item) => set({ id: item.id, label: item.label })} />}
      {value && <Button type="button" size="icon" variant="ghost" className="size-11" aria-label={tasks("removeRecord", { kind: label })} onClick={() => set(null)}><X aria-hidden="true" /></Button>}
    </div>;
  };
  // A task started from a record shows what it is linked to straight away; otherwise the links are one of the rarer fields.
  const fromRecord = Boolean(links?.contact || links?.company || links?.deal);
  const records = <Field className="gap-[7px]" role="group" aria-label={tasks("linkedTo")}><FieldLabel className="text-muted-foreground text-xs font-medium">{tasks("linkedTo")}</FieldLabel>
    {deal && <div className="flex min-h-12 items-center gap-2 rounded-[12px] border bg-[var(--hv-field)] px-3"><Kanban className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="min-w-0 flex-1 truncate text-sm">{deal.label}</span>
      <Button type="button" size="icon" variant="ghost" className="size-11" aria-label={tasks("removeRecord", { kind: tasks("deal") })} onClick={() => setDeal(null)}><X aria-hidden="true" /></Button></div>}
    {linked("contact", contact, setContact)}{linked("company", company, setCompany)}
  </Field>;
  return <QuickSheet formId="task" title={t("taskTitle")} submitLabel={t("createTask")} busyLabel={tasks("saving")} busy={state.busy} submitDisabled={me === null || state.blocked} error={state.error} onClose={onClose} onSubmit={submit}>
    <QuickField id="qn-task-title" label={t("title")}><Input id="qn-task-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <div className="grid grid-cols-2 gap-[10px]">
      <QuickField id="qn-task-date" label={t("due")}><DatePicker id="qn-task-date" name="date" required={repeat !== "none"} /></QuickField>
      <QuickField id="qn-task-time" label={t("time")}><Input id="qn-task-time" name="time" type="time" /></QuickField>
    </div>
    <QuickField id="qn-task-owner" label={t("assignedTo")} optional={t("optional")}>
      <NativeSelect id="qn-task-owner" name="owner" value={owner ?? me ?? ""} onChange={(event) => setOwner(event.target.value)} className="w-full">
        <NativeSelectOption value="">{tasks("unassigned")}</NativeSelectOption>
        {me && <NativeSelectOption value={me}>{t("me")}</NativeSelectOption>}
        {members.filter((member) => member.id !== me).map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
      </NativeSelect>
    </QuickField>
    {fromRecord && records}
    <QuickMore>
      {projects.length > 0 && <QuickField id="qn-task-project" label={t("project")}><NativeSelect id="qn-task-project" value={list} onChange={(event) => setList(event.target.value)} className="w-full">
        <NativeSelectOption value="">{t("noProject")}</NativeSelectOption>{projects.map((project) => <NativeSelectOption key={project.id} value={project.id}>{project.name}</NativeSelectOption>)}
      </NativeSelect></QuickField>}
      <QuickField id="qn-task-priority" label={t("priority")}><NativeSelect id="qn-task-priority" name="priority" defaultValue="none" className="w-full">
        {priorities.map((value) => <NativeSelectOption key={value} value={value}>{t(`priorities.${value}`)}</NativeSelectOption>)}
      </NativeSelect></QuickField>
      <QuickField id="qn-task-repeat" label={tasks("repeat")}><NativeSelect id="qn-task-repeat" value={repeat} onChange={(event) => setRepeat(event.target.value as TaskRepeat)} className="w-full">
        {taskRepeats.map((value) => <NativeSelectOption key={value} value={value}>{tasks(`repeats.${value}`)}</NativeSelectOption>)}
      </NativeSelect></QuickField>
      <QuickField id="qn-task-notes" label={t("notes")}><Textarea id="qn-task-notes" name="notes" maxLength={5000} /></QuickField>
      <SubtaskFields value={subtasks} onChange={setSubtasks} />
      {!fromRecord && records}
    </QuickMore>
    {state.link}
  </QuickSheet>;
}
