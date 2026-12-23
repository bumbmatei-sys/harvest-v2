"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { authClient } from "@/lib/auth-client";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickMore, QuickSheet } from "./quick-form";
import { useDraftSave } from "./use-draft-save";

const priorities = ["none", "low", "medium", "high"] as const;

/** Task: `POST .../crm/tasks`. There is no separate task editor to open, so this drawer has none. */
export function QuickNewTask({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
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
      assigneeUserId: value("owner") || null, projectId: value("project") || null } }), [], false);
  }
  return <QuickSheet long formId="task" title={t("taskTitle")} submitLabel={t("createTask")} busyLabel={tasks("saving")} busy={state.busy} submitDisabled={me === null || state.blocked} error={state.error} onClose={onClose} onSubmit={submit}>
    <QuickField id="qn-task-title" label={t("title")}><Input id="qn-task-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <div className="grid grid-cols-2 gap-[10px]">
      <QuickField id="qn-task-date" label={t("due")}><DatePicker id="qn-task-date" name="date" /></QuickField>
      <QuickField id="qn-task-time" label={t("time")}><Input id="qn-task-time" name="time" type="time" /></QuickField>
    </div>
    <QuickField id="qn-task-owner" label={t("assignedTo")}>
      <NativeSelect id="qn-task-owner" name="owner" value={owner ?? me ?? ""} onChange={(event) => setOwner(event.target.value)} className="w-full">
        <NativeSelectOption value="">{tasks("unassigned")}</NativeSelectOption>
        {me && <NativeSelectOption value={me}>{t("me")}</NativeSelectOption>}
        {members.filter((member) => member.id !== me).map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
      </NativeSelect>
    </QuickField>
    <QuickMore>
      {projects.length > 0 && <QuickField id="qn-task-project" label={t("project")}><NativeSelect id="qn-task-project" name="project" defaultValue="" className="w-full">
        <NativeSelectOption value="">{t("noProject")}</NativeSelectOption>{projects.map((project) => <NativeSelectOption key={project.id} value={project.id}>{project.name}</NativeSelectOption>)}
      </NativeSelect></QuickField>}
      <QuickField id="qn-task-priority" label={t("priority")}><NativeSelect id="qn-task-priority" name="priority" defaultValue="none" className="w-full">
        {priorities.map((value) => <NativeSelectOption key={value} value={value}>{t(`priorities.${value}`)}</NativeSelectOption>)}
      </NativeSelect></QuickField>
      <QuickField id="qn-task-notes" label={t("notes")}><Textarea id="qn-task-notes" name="notes" maxLength={5000} /></QuickField>
    </QuickMore>
    {state.link}
  </QuickSheet>;
}
