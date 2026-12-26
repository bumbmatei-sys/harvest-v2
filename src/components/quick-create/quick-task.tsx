"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { UserRound, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { useRequest } from "@/hooks/use-request";
import { useOnce } from "@/hooks/use-once";
import { instantToZoned } from "@/lib/crm-tasks";
import { useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { authClient } from "@/lib/auth-client";
import { notify } from "@/lib/toast";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "./quick-form";

const methods = ["call", "message", "meet"] as const;
/** The next whole hour on the ministry's clock, as the date and time the form sends (the server reads them in the same zone). */
function nextHour(timeZone: string) {
  const [date, time] = instantToZoned(new Date(Date.now() + 3_600_000), timeZone).split("T");
  return { date, time: `${time.slice(0, 2)}:00` };
}

/**
 * Follow-up and Reminder (navigation reference `form()`), both a task over the existing Tasks service: a follow-up names a person (linked to their record), how and
 * what to discuss, when and who owns it; a reminder is a task for the person themself. "How" is kept as the title's first words, as in the reference. Nothing is sent
 * to anyone: no reminder delivery exists, and the sheet says so.
 */
export function QuickTask({ kind, tenantId, person: preset, what: presetWhat, how: presetHow, onClose }: { kind: "followUp" | "reminder"; tenantId: string; /** "Next step" fills in what it is about. */ what?: string; how?: (typeof methods)[number]; /** The person page's Schedule follow-up fills the person in. */ person?: PickerItem; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const follow = kind === "followUp", timeZone = useMinistryTimeZone();
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]), [me, setMe] = useState<string | null>(null), [person, setPerson] = useState<PickerItem | null>(preset ?? null), [accountFailed, setAccountFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [due] = useState(() => nextHour(timeZone)), once = useOnce(), errors = useTranslations("Errors");
  useEffect(() => {
    let live = true;
    void request<{ members: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/crm/tasks?assignee=any`, { method: "GET" }).then((result) => { if (live && result.ok) setMembers(result.data.members); });
    // Without the signed-in person a reminder cannot be saved (it would be unassigned), so a failed account read says so and offers another try.
    const failed = () => { if (live) setAccountFailed(true); };
    void authClient.getSession().then((session) => {
      if (!live) return;
      const id = session.data?.user.id;
      if (!id) return failed();
      setMe(id); setAccountFailed(false);
    }, failed);
    return () => { live = false; };
  }, [request, tenantId, attempt]);
  async function submit(form: FormData) {
    const what = String(form.get("title") ?? "").trim();
    if (follow && !person) { setError(t("choosePerson")); return; }
    const how = String(form.get("how") ?? "call");
    const title = follow ? `${t(`how.${how}` as never)} ${person!.label} · ${what}` : what;
    setBusy(true); setError("");
    const task = { title: title.slice(0, 200), dueAt: `${String(form.get("date") ?? "")}T${String(form.get("time") ?? "")}`, assigneeUserId: follow ? String(form.get("owner") ?? "") || null : me, contactId: follow ? person!.id : null };
    const result = await request(`/api/workspaces/${tenantId}/crm/tasks`, { method: "POST", headers: { "Idempotency-Key": once.key(task) }, body: task });
    setBusy(false);
    if (!result.ok) { setError(once.answered(result) ? errors("maybeSavedSafe") : result.error); return; }
    once.answered(result);
    notify.success(follow ? t("followUpSaved") : t("reminderSaved"));
    onClose(); router.refresh();
  }
  return <QuickSheet fit={kind === "followUp"} formId={kind} title={follow ? t("followUpTitle") : t("reminderTitle")} submitLabel={follow ? t("scheduleFollowUp") : t("saveReminder")} busyLabel={tasks("saving")} busy={busy} submitDisabled={me === null} error={error} onClose={() => { once.closed(() => router.refresh()); onClose(); }} onSubmit={(form) => void submit(form)}>
    {follow && <QuickField id="qt-person" label={t("person")}>
      <div data-form-row="" className="flex h-12 items-center gap-2 rounded-[12px] border px-3">
        <UserRound className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <span id="qt-person" className={person ? "min-w-0 flex-1 truncate text-sm" : "text-muted-foreground min-w-0 flex-1 truncate text-sm"}>{person?.label ?? t("noPerson")}</span>
        <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={person ? [person.id] : []} title={t("choosePersonTitle")}
          placeholder={tasks("searchPeople")} emptyLabel={tasks("noRecordsFound")} align="end"
          trigger={<Button type="button" size="sm" variant="ghost" className="h-11 text-xs">{person ? tasks("change") : tasks("choose")}</Button>} onSelect={(item) => { setPerson(item); }} />
        {person && <Button type="button" size="icon" variant="ghost" className="size-11" aria-label={t("removePerson")} onClick={() => setPerson(null)}><X aria-hidden="true" /></Button>}
      </div>
    </QuickField>}
    {follow && <QuickField id="qt-how" label={t("howLabel")}>
      <NativeSelect id="qt-how" name="how" defaultValue={presetHow ?? "call"} className="w-full">{methods.map((value) => <NativeSelectOption key={value} value={value}>{t(`how.${value}`)}</NativeSelectOption>)}</NativeSelect>
    </QuickField>}
    <QuickField id="qt-title" label={follow ? t("whatToDiscuss") : t("remindMeTo")}><Input id="qt-title" name="title" required defaultValue={presetWhat?.slice(0, 150)} maxLength={150} autoComplete="off" /></QuickField>
    <div className="grid grid-cols-2 gap-3">
      <QuickField id="qt-date" label={t("date")}><DatePicker id="qt-date" name="date" required defaultValue={due.date} /></QuickField>
      <QuickField id="qt-time" label={t("time")}><Input id="qt-time" name="time" type="time" required defaultValue={due.time} /></QuickField>
    </div>
    {follow && <QuickField id="qt-owner" label={t("assignedTo")}>
      <NativeSelect id="qt-owner" name="owner" defaultValue={me ?? ""} key={`${me ?? "none"}-${members.length}`} className="w-full">
        <NativeSelectOption value="">{tasks("unassigned")}</NativeSelectOption>
        {/* The signed-in person is the default from the start, before the member list has arrived. */}
        {me && <NativeSelectOption value={me}>{t("me")}</NativeSelectOption>}
        {members.filter((member) => member.id !== me).map((member) => <NativeSelectOption key={member.id} value={member.id}>{member.name}</NativeSelectOption>)}
      </NativeSelect>
    </QuickField>}
    {accountFailed && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-2">{t("accountLoadFailed")}
      <Button type="button" variant="outline" className="h-11" onClick={() => { setAccountFailed(false); setAttempt((value) => value + 1); }}>{t("tryAgain")}</Button></AlertDescription></Alert>}
    {!follow && <p className="text-muted-foreground text-xs">{t("reminderNote")}</p>}
  </QuickSheet>;
}
