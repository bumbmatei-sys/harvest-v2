/** Derived from Shadcn UI Kit item form-layout18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the event form's field order (title, team, a start and end pair, how many). It now sits in the shared quick sheet; the start and end are the shared date field with a time of day. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { SaveClash } from "@/components/save-clash";
import { useOnce } from "@/hooks/use-once";
import { settle, threeWay } from "@/lib/three-way";
import { blankShift, shiftBody, shiftShape, shiftDraft, shiftIssues, type RosterRole, type RosterSlot, type ShiftDraft, type ShiftIssue } from "@/lib/volunteer-roster-ui";
import { fromLocalInput } from "@/lib/event-view";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/searchable-select";
import { NameSheet } from "@/components/quick-create/name-sheet";
import type { RosterAct } from "./volunteers-screen";

/** Create or edit one shift: title, team, start and end in the ministry's time zone, and how many people. */
export function ShiftDialog({ open, onOpenChange, slot, copy, roles, day, timeZone, act }: {
  /** A shift a new one starts from ("Duplicate"). */ copy?: RosterSlot | null;
  open: boolean; onOpenChange: (open: boolean) => void; slot: RosterSlot | null; roles: RosterRole[]; day: string; timeZone: string; act: RosterAct;
}) {
  const t = useTranslations("Volunteers"), format = useFormatter();
  const fresh = () => slot ? shiftDraft(slot, timeZone) : copy ? { ...shiftDraft(copy, timeZone), id: undefined } : blankShift(roles[0]?.id ?? "", day);
  // A service's shift takes its name, team and time from the service; only the places are set here.
  const ofService = Boolean(slot?.serviceId);
  const [draft, setDraft] = useState<ShiftDraft>(fresh), [shown, setShown] = useState<ShiftIssue[]>([]), [busy, setBusy] = useState(false);
  // What the form started from: a save names it, so another leader's newer times or places are not written over.
  const [was, setWas] = useState(() => slot ? shiftDraft(slot, timeZone) : null), [theirs, setTheirs] = useState<ShiftDraft | null>(null);
  const once = useOnce(), team = useOnce();
  const set = (patch: Partial<ShiftDraft>) => { setDraft((current) => ({ ...current, ...patch })); setShown([]); };
  // A team made from the picker is chosen once the roster has read it back (it is found by the name it was given).
  const [naming, setNaming] = useState<string | null>(null), [made, setMade] = useState("");
  const roleId = draft.roleId || roles.find((role) => role.name === made)?.id || "";
  async function createTeam(name: string) {
    if (!await act({ action: "role", people: [], name, department: null, description: "" }, undefined, undefined, team.key(name))) return t("errors.failed");
    team.answered({ ok: true });
    set({ roleId: "" }); setMade(name);
  }
  const issue = (...keys: ShiftIssue[]) => keys.find((key) => shown.includes(key));
  const close = (next: boolean) => { if (!next) { once.closed(() => {}); team.closed(() => {}); setDraft(fresh()); setShown([]); setTheirs(null); setWas(slot ? shiftDraft(slot, timeZone) : null); } onOpenChange(next); };
  // A role of the edited shift that is archived still shows, so the select never silently changes team.
  const options = slot && !roles.some((role) => role.id === slot.roleId) ? [...roles, { id: slot.roleId, name: t("noRole") }] : roles;

  async function save(from = was, ready: ShiftDraft = { ...draft, roleId }) {
    const body = shiftBody(ready, timeZone);
    if (!body) { setShown(shiftIssues(ready, timeZone)); return; }
    setBusy(true);
    const before = from && shiftBody(from, timeZone);
    const started = before && { roleId: before.roleId, title: before.title, startsAt: before.startsAt, endsAt: before.endsAt, needed: before.needed, open: before.open };
    let ok = false;
    try {
      ok = await act(ofService ? { action: "places", slotId: slot!.id, needed: body.needed, ...(started ? { was: { needed: started.needed } } : {}) } : { ...body, ...(started ? { was: started } : {}) }, undefined, (stored) => {
        // A service's shift answers its places; another answers as the server compares it: start and end in one field, to the minute, in UTC.
        const saved = stored as { needed: number } & ReturnType<typeof shiftShape>;
        const [from, to] = (saved.when ?? "/").split("/");
        setTheirs(ofService ? { ...ready, needed: String(saved.needed) }
          : shiftDraft({ ...slot!, roleId: saved.roleId!, title: saved.title!, startsAt: `${from}:00.000Z`, endsAt: `${to}:00.000Z`, needed: saved.needed, open: saved.open! }, timeZone));
      }, draft.id ? undefined : once.key(body));
    } finally { setBusy(false); }
    if (ok) { once.answered({ ok: true }); close(false); }
  }
  // Start and end are one field: a merge never makes a shift that ends before it starts.
  const words = (value: ShiftDraft) => ({ roleId: value.roleId, title: value.title, needed: value.needed, open: value.open, when: `${value.startsAt}/${value.endsAt}` });
  function answer(keep: "mine" | "theirs") {
    const { when: merged, ...rest } = settle(words(was!), words({ ...draft, roleId }), words(theirs!), keep);
    const [startsAt, endsAt] = merged.split("/");
    const next = { ...draft, ...rest, startsAt, endsAt };
    setDraft(next); setWas(theirs); setTheirs(null);
    if (keep === "mine") void save(theirs, next);
  }
  const at = (value: string) => { const iso = fromLocalInput(value, timeZone); return iso ? format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short", timeZone }) : value; };
  const stored = () => threeWay(words(was!), words({ ...draft, roleId }), words(theirs!)).clashes.flatMap((key) =>
    key === "title" ? [{ label: t("form.title"), value: theirs!.title }]
      : key === "roleId" ? [{ label: t("form.role"), value: options.find((role) => role.id === theirs!.roleId)?.name ?? "" }]
        : key === "needed" ? [{ label: t("form.needed"), value: theirs!.needed }]
          : key === "when" ? [{ label: t("form.start"), value: at(theirs!.startsAt) }, { label: t("form.end"), value: at(theirs!.endsAt) }] : []);
  const error = (key: ShiftIssue | undefined) => key ? <FieldError>{t(`form.issues.${key}`)}</FieldError> : null;
  // The draft keeps "day T time"; the day and the time are two fields over it. An end with no day yet takes the start's day.
  const part = (value: string) => { const [date = "", time = ""] = value.split("T"); return { date, time }; };
  const starts = part(draft.startsAt), ends = part(draft.endsAt);
  const when = (id: "start" | "end", label: string, timeLabel: string, value: { date: string; time: string }, invalid: boolean, change: (next: { date: string; time: string }) => void) => <div className="grid grid-cols-2 gap-[10px]">
    <QuickField id={`shift-${id}`} label={label}><DatePicker id={`shift-${id}`} required disabled={ofService} value={value.date} onChange={(date) => change({ ...value, date })} /></QuickField>
    <QuickField id={`shift-${id}-time`} label={timeLabel}><Input id={`shift-${id}-time`} type="time" disabled={ofService} value={value.time} aria-invalid={invalid ? true : undefined} onChange={(event) => change({ ...value, time: event.target.value })} /></QuickField>
  </div>;

  if (!open) return null;
  return <><QuickSheet formId="shift" title={slot ? t("form.editTitle") : t("form.newTitle")} submitLabel={t("form.save")} busyLabel={t("form.saving")} busy={busy} submitDisabled={!roleId} error="" onClose={() => close(false)} onSubmit={() => void save()} marker={{ "data-shift-dialog": "" }}>
    <div className="flex flex-col gap-[15px]">
      {theirs && was && <SaveClash disabled={busy} theirs={stored()} onMine={() => answer("mine")} onTheirs={() => answer("theirs")} />}
      <QuickField id="shift-title" label={t("form.title")}><Input id="shift-title" maxLength={120} required disabled={ofService} value={draft.title} aria-invalid={issue("title") ? true : undefined} onChange={(event) => set({ title: event.target.value })} />{error(issue("title"))}</QuickField>
      <QuickField id="shift-role" label={t("form.role")}>{ofService
        ? <Input id="shift-role" disabled value={options.find((role) => role.id === roleId)?.name ?? ""} />
        : <SearchableSelect id="shift-role" ariaLabel={t("form.role")} className="w-full" value={roleId || undefined} onChange={(value) => set({ roleId: value ?? "" })}
          options={options.map((role) => ({ value: role.id, label: role.name }))} placeholder={t("form.noRoles")} searchLabel={t("form.searchTeams")} emptyLabel={t("form.noTeamMatch")}
          createNew={{ label: t("roleForm.newTitle"), onSelect: setNaming }} />}{error(issue("role"))}</QuickField>
      {when("start", t("form.start"), t("form.startTime"), starts, Boolean(issue("start")), (next) => set({ startsAt: `${next.date}T${next.time}`, ...(ends.date ? {} : { endsAt: `${next.date}T${ends.time}` }) }))}
      {error(issue("start"))}
      {when("end", t("form.end"), t("form.endTime"), ends, Boolean(issue("end", "order")), (next) => set({ endsAt: `${next.date}T${next.time}` }))}
      {error(issue("end", "order"))}
      <QuickField id="shift-needed" label={t("form.needed")}><Input id="shift-needed" type="number" inputMode="numeric" min={1} max={500} className="w-32" value={draft.needed} aria-invalid={issue("needed") ? true : undefined} onChange={(event) => set({ needed: event.target.value })} />{error(issue("needed"))}</QuickField>
    </div>
  </QuickSheet>
  <NameSheet open={naming !== null} onOpenChange={(next) => { if (!next) setNaming(null); }} title={t("roleForm.newTitle")} label={t("roleForm.name")} initial={naming ?? ""} maxLength={120} submitLabel={t("form.save")} onSubmit={createTeam} />
  </>;
}
