"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Ban, Copy, Ellipsis, Repeat, Users } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { NextStep, NextStepItems, NextStepForm } from "@/components/next-step/next-step";
import type { NextStepAction } from "@/lib/next-step";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { EditorShell } from "@/components/editor/editor-shell";
import { useEditorHosted } from "@/components/editor/editor-context";
import { EventBadges, EventCard } from "@/components/events/event-card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { EventPublicPageField } from "@/components/events/event-public-page-field";
import type { SeriesImpact } from "@/server/events";
import { RepeatFields, SeriesDates, SeriesScopeSheet, type SeriesScope } from "@/components/events/event-series";
import { EventCoverPicker, type CoverChange } from "@/components/events/event-cover-picker";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { FormSection } from "@/components/form-section";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { StatusBadge } from "@/components/status-badge";
import { StickySaveBar } from "@/components/sticky-save-bar";
import { Textarea } from "@/components/ui/textarea";
import { WizardLayout } from "@/components/wizard-layout";
import { useCrmRequest } from "@/components/crm/request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { eventSteps, fieldProblems, followSeries, reminderPresets, saveBody, timeZoneOptions, type EventFields, type EventStep, type FieldProblem } from "@/lib/event-form";
import { fromLocalInput, type EventItem } from "@/lib/event-view";

type SaveResult = { outcome: "ok"; event: EventItem } | { outcome: "full" };
type SeriesResult = { outcome: "ok"; event: EventItem; created: string[] } | { outcome: "full" };
type SeriesChange = { event: EventItem; created: string[]; changed?: number };
const same = (a: EventFields, b: EventFields) => (Object.keys(a) as (keyof EventFields)[]).every((key) => a[key] === b[key]);

/**
 * Create and edit an event in the shared editor: details, schedule, access, with the draft shown as members will see it.
 * `initial` is null for a new event (its id comes from the page, so a retried save is the same event). Saving, publishing and
 * cancelling go to the Events API; the form never decides who may do what.
 */
export function EventForm({ tenantId, eventId, initial, initialFields, listHref, rosterHref, now, copiedJoinLink, nextSteps = [] }: {
  /** "Next step" actions this member may take from a saved event. */ nextSteps?: NextStepAction[];
  tenantId: string; eventId: string; initial: EventItem | null; initialFields: EventFields; listHref: string; rosterHref: string | null; now: number;
  /** Duplicate only: the join link carried over from the original, named above the form so it is noticed (it sits on a later step). */ copiedJoinLink?: string;
}) {
  const t = useTranslations("Events"), format = useFormatter(), request = useCrmRequest(), router = useRouter(), hosted = useEditorHosted();
  const [stepping, setStepping] = useState<NextStepAction | null>(null);
  const [data, setData] = useState<EventItem | null>(initial), [saved, setSaved] = useState(initialFields), [fields, setFields] = useState(initialFields);
  const [step, setStep] = useState<EventStep>("details"), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [stale, setStale] = useState(false);
  const [touched, setTouched] = useState(false), [confirmCancel, setConfirmCancel] = useState(false), [coverBusy, setCoverBusy] = useState(false);
  const endpoint = `/api/workspaces/${tenantId}/events/${eventId}`;
  const [ask, setAsk] = useState<"save" | "publish" | "cancel" | "end" | null>(null), [revision, setRevision] = useState(0);
  const cancelled = data?.status === "cancelled", dirty = !same(fields, saved), series = data?.series ?? null;
  const problems = fieldProblems(fields), shown = (problem: FieldProblem) => touched && problems.includes(problem);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy || coverBusy);
  const set = <K extends keyof EventFields>(key: K, value: EventFields[K]) => { setNotice(""); setFields((previous) => ({ ...previous, [key]: value })); };
  const cover = useEventCoverUrl(endpoint, data?.coverFileId ?? null);
  // The cover routes change the event on their own, so the new version must reach the next Save.
  const coverChanged = ({ coverFileId, version }: CoverChange) => { setNotice(""); setData((previous) => previous && { ...previous, coverFileId, version }); };
  const zones = timeZoneOptions(fields.timeZone);
  const reminders = [...new Set([...reminderPresets, ...(fields.reminder ? [Number(fields.reminder)] : [])])].sort((a, b) => a - b);

  function fail(result: { status: number; error: string }) { setStale(result.status === 409); setError(result.error); }
  /** A series keeps what the server now holds: the form follows it. */
  function follow(event: EventItem) { const next = followSeries(fields, event); setData(event); setFields(next.fields); setSaved(next.saved); setRevision((value) => value + 1); }
  /** The end date goes with a change to several dates only when it was edited; empty means no end. */
  const endChange = () => (series && fields.until !== (series.until ?? "") ? { until: fields.until || null } : {});
  /** What a change to more than one date would do, before it is made. */
  async function impactOf(action: "save" | "publish" | "cancel" | "end", scope: SeriesScope): Promise<SeriesImpact | null> {
    const cancelling = action === "cancel" || action === "end";
    const body = saveBody(fields);
    if (!data || (!cancelling && !body)) return null;
    const result = await request<{ impact: SeriesImpact }>(`${endpoint}/series`, cancelling
      ? { method: "PATCH", body: { action: "cancel", scope, version: data.version, preview: true } }
      : { method: "PUT", body: { version: data.version, scope, ...body!, ...endChange(), preview: true } });
    if (!result.ok) { setAsk(null); fail(result); return null; }
    return result.data.impact;
  }
  async function save(scope: SeriesScope = "one"): Promise<EventItem | null> {
    setTouched(true);
    const body = saveBody(fields);
    if (!body) { setError(t("fixFields")); return null; }
    if (data && !dirty) return data;
    if (data && series && scope !== "one") {
      const result = await request<SeriesResult>(`${endpoint}/series`, { method: "PUT", body: { version: data.version, scope, ...body, ...endChange() } });
      if (!result.ok) { fail(result); return null; }
      if (result.data.outcome === "full") { setError(t("capacityBelow")); setStep("access"); return null; }
      follow(result.data.event);
      return result.data.event;
    }
    const result = await request<SaveResult>(endpoint, { method: "PUT", body: { version: data?.version ?? 0, ...body } });
    if (!result.ok) { fail(result); return null; }
    if (result.data.outcome === "full") { setError(t("capacityBelow")); setStep("access"); return null; }
    const event = result.data.event;
    setData(event);
    if (!series && fields.repeat) {
      // The event is saved; if making it repeat fails, the choice stays on the form to try again.
      setSaved({ ...fields, repeat: "", until: "" });
      const made = await request<SeriesChange>(`${endpoint}/series`, { method: "POST", body: { version: event.version, frequency: fields.repeat, until: fields.until || null } });
      if (!made.ok) { fail(made); if (!initial) router.replace(`${listHref}/${eventId}`); return null; }
      follow(made.data.event);
      setNotice(t("repeat.madeNotice", { count: made.data.created.length }));
      return made.data.event;
    }
    setSaved(fields);
    return event;
  }
  async function run(action: "save" | "publish", scope: SeriesScope = "one") {
    setBusy(true); setError(""); setNotice(""); setStale(false);
    const event = await save(scope);
    if (event && action === "publish") {
      if (event.series) {
        const result = await request<SeriesChange>(`${endpoint}/series`, { method: "PATCH", body: { action: "publish", version: event.version } });
        if (result.ok) { follow(result.data.event); setNotice(t("publishedNotice")); } else fail(result);
      } else {
        const result = await request<EventItem>(endpoint, { method: "PATCH", body: { action: "publish", version: event.version } });
        if (result.ok) { setData(result.data); setNotice(t("publishedNotice")); } else fail(result);
      }
    } else if (event && !(!series && event.series)) setNotice(t("savedNotice"));
    if (event && !initial) router.replace(`${listHref}/${eventId}`);
    setBusy(false);
  }
  /** Saving or publishing changes to one date of a series first asks which dates they are for. */
  function start(action: "save" | "publish") {
    if (series && dirty && saveBody(fields)) setAsk(action);
    else void run(action);
  }
  async function cancel(scope: SeriesScope = "one") {
    if (!data) return;
    setBusy(true); setError(""); setStale(false);
    if (scope === "one") {
      const result = await request<EventItem>(endpoint, { method: "PATCH", body: { action: "cancel", version: data.version } });
      if (result.ok) { setData(result.data); setRevision((value) => value + 1); setNotice(t("cancelledNoticeOwner")); } else fail(result);
    } else {
      const result = await request<SeriesChange>(`${endpoint}/series`, { method: "PATCH", body: { action: "cancel", scope, version: data.version } });
      if (result.ok) { follow(result.data.event); setNotice(t("repeat.cancelled", { count: result.data.changed ?? 0 })); } else fail(result);
    }
    setConfirmCancel(false); setBusy(false);
  }
  const askCancel = () => { if (series) setAsk("cancel"); else setConfirmCancel(true); };
  const [repeatHelp, setRepeatHelp] = useState(false);

  const valid = { details: !!fields.title.trim(), schedule: !problems.includes("start") && !problems.includes("end") && !problems.includes("order") && !problems.includes("until"), access: !problems.includes("capacity") && !problems.includes("join") };
  // A new event starts with filled-in times and an empty access step, so those are ticked only once something on them was changed (or it is saved).
  const changed = (...keys: (keyof EventFields)[]) => !!data || keys.some((key) => fields[key] !== initialFields[key]);
  const done = { details: valid.details, schedule: valid.schedule && changed("startsAt", "endsAt", "timeZone", "repeat"), access: valid.access && changed("joinUrl", "capacity", "reminder") };
  const steps = eventSteps.map((id) => ({ id, label: t(`steps.${id}`), done: done[id], attention: touched && (id === "details" ? problems.includes("title") : id === "schedule" ? !valid.schedule : !valid.access) }));
  // On a phone the summary above the form carries the status (with the date tile), so the header badge is desktop only.
  const status = <span className="max-lg:hidden">{data ? <StatusBadge tone={data.status === "published" ? "success" : data.status === "cancelled" ? "danger" : "pending"} label={t(`phases.${data.status === "published" ? "upcoming" : data.status}`)} dot /> : <StatusBadge tone="pending" label={t("phases.draft")} dot />}</span>;
  const title = data?.title || t("newEvent");
  const publishable = !cancelled && data?.status !== "published";
  // Desktop keeps its header buttons; a phone gets More in the top bar (Attendees, Cancel event) and Publish as the bottom button (Harvest Mobile M6).
  const actions = <div className="contents max-lg:hidden">
    {series && !cancelled && <Button type="button" variant="outline" className="min-h-11" onClick={() => setRepeatHelp(true)}>{t("repeat.change")}</Button>}
    {rosterHref && <Button asChild variant="outline" className="min-h-11"><Link href={rosterHref}><Users aria-hidden="true" />{t("roster")}</Link></Button>}
    {data && <NextStep tenantId={tenantId} actions={nextSteps} />}
    {data && !cancelled && <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={askCancel}>{t("cancelEvent")}</Button>}
    {data && <Button asChild variant="outline" className="min-h-11"><Link href={`${listHref}/new?from=${eventId}`}><Copy aria-hidden="true" />{t("duplicate")}</Link></Button>}
    {publishable && <Button type="button" className="min-h-11" disabled={busy} onClick={() => start("publish")}>{series ? t("repeat.publish") : t("publish")}</Button>}
  </div>;
  const phoneMenu = (rosterHref || data) && <ShellHeaderPortal><div className="ms-auto lg:hidden" data-event-phone-actions="">
    <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("eventActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52" sheetTitle={t("eventActions")}>
        {rosterHref && <DropdownMenuItem asChild className="min-h-11"><Link href={rosterHref}><Users aria-hidden="true" />{t("attendees")}</Link></DropdownMenuItem>}
        {data && <NextStepItems actions={nextSteps} onPick={setStepping} />}
        {data && <DropdownMenuItem asChild className="min-h-11"><Link href={`${listHref}/new?from=${eventId}`}><Copy aria-hidden="true" />{t("duplicate")}</Link></DropdownMenuItem>}
        {series && !cancelled && <DropdownMenuItem className="min-h-11" onSelect={() => setRepeatHelp(true)}><Repeat aria-hidden="true" />{t("repeat.change")}</DropdownMenuItem>}
        {data && !cancelled && <DropdownMenuItem variant="destructive" className="min-h-11" disabled={busy} onSelect={askCancel}><Ban aria-hidden="true" />{t("cancelEvent")}</DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu>
  </div></ShellHeaderPortal>;
  // Phones have the top bar back button and title pill, so no breadcrumb.
  const stepForm = stepping && <NextStepForm tenantId={tenantId} action={stepping} onClose={() => setStepping(null)} />;
  const breadcrumb = <Breadcrumb className="max-lg:hidden"><BreadcrumbList><BreadcrumbItem><BreadcrumbLink asChild><Link href={listHref}>{t("title")}</Link></BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>{title}</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>;
  const sidebar = { typeLabel: t("typeLabel"), status: { kind: data?.status === "published" ? "live" as const : "draft" as const, label: t(`phases.${data?.status === "published" ? "upcoming" : data?.status ?? "draft"}`) },
    back: { href: listHref, label: t("title") }, dirty };
  const starts = fromLocalInput(fields.startsAt, fields.timeZone), ends = fromLocalInput(fields.endsAt, fields.timeZone);
  const clock = { timeZone: fields.timeZone, weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" } as const;
  const when = !starts ? "" : ends && !problems.includes("order") ? format.dateTimeRange(new Date(starts), new Date(ends), clock) : format.dateTime(new Date(starts), clock);
  const preview = <Card className={cover.url && data?.coverFileId ? "gap-0 overflow-hidden py-0" : undefined}>
    {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed address from the server; not optimisable */}
    {cover.url && data?.coverFileId && <img src={cover.url} alt="" className="aspect-video w-full object-cover" data-testid="cover-preview" onError={cover.failed} />}
    <CardContent className={cover.url && data?.coverFileId ? "space-y-2 py-6" : "space-y-2 pt-6"}>
    <p className="text-base font-semibold break-words">{fields.title.trim() || t("untitled")}</p>
    {when && <p className="text-sm text-muted-foreground" data-event-preview-time="" suppressHydrationWarning>{t("previewTime", { range: when, zone: fields.timeZone })}</p>}
    {fields.capacity.trim() && !problems.includes("capacity") && <p className="text-sm text-muted-foreground">{t("seatsTotal", { count: Number(fields.capacity) })}</p>}
    {data && <EventBadges event={data} now={now} manage />}
    <Button className="min-h-11 w-full" disabled>{t("going")}</Button>
  </CardContent></Card>;
  const invalid = (problem: FieldProblem) => shown(problem) || undefined;
  const message = (problem: FieldProblem, key: "titleRequired" | "invalidStart" | "invalidEnd" | "endBeforeStart" | "invalidCapacity" | "invalidLink") => shown(problem) && <FieldError>{t(key)}</FieldError>;

  return <EditorShell breadcrumb={breadcrumb} title={title} status={status} actions={actions} steps={steps} current={step} onStep={(id) => setStep(id as EventStep)}
    stepsLabel={t("stepsLabel")} previewLabel={t("preview")} sidebar={sidebar} preview={preview}>
    {stepForm}
    {phoneMenu}
    {/* Phone (Eden 22): the date tile beside the title, the time and the badges, above the form. */}
    {data && <EventCard event={{ ...data, title: fields.title.trim() || data.title }} now={now} manage className="border-0 bg-transparent p-0 lg:hidden" />}
    {copiedJoinLink && !data && fields.joinUrl === copiedJoinLink && <Alert role="status" data-event-copied-link=""><AlertDescription className="break-all">{t("copiedJoinLink", { link: copiedJoinLink })}</AlertDescription></Alert>}
    {cancelled && <Alert role="status"><AlertDescription>{t("readOnlyCancelled")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}{stale && <Button type="button" variant="outline" className="min-h-11" onClick={() => location.reload()}>{t("reload")}</Button>}</AlertDescription></Alert>}
    {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
    <WizardLayout steps={steps} current={step} onStepChange={(id) => setStep(id as EventStep)} stepsLabel={t("stepsLabel")} stepper={false} focusOnStepChange={hosted}>
      {step === "details" && <FormSection title={<span className="sr-only">{t("steps.details")}</span>}>
        <Field data-invalid={invalid("title")}><FieldLabel htmlFor="event-title">{t("fieldTitle")}</FieldLabel>
          <Input id="event-title" className="min-h-11" value={fields.title} maxLength={120} required disabled={cancelled} aria-invalid={invalid("title")} onChange={(e) => set("title", e.target.value)} />{message("title", "titleRequired")}</Field>
        <Field><FieldLabel htmlFor="event-description">{t("fieldDescription")}</FieldLabel>
          <Textarea id="event-description" rows={5} value={fields.description} maxLength={4000} disabled={cancelled} onChange={(e) => set("description", e.target.value)} /></Field>
        {/* After the words: a new event has nothing to hang a cover on until it is saved, so the first thing on the screen is never a locked box. */}
        <EventCoverPicker endpoint={endpoint} saved={!!data} coverFileId={data?.coverFileId ?? null} version={data?.version ?? 0} url={cover.url} onUrlFailed={cover.failed}
          onChange={coverChanged} onBusyChange={setCoverBusy} disabled={cancelled} />
        {data && <LinkedRecords tenantId={tenantId} record={{ kind: "event", id: data.id }} />}
      </FormSection>}
      {step === "schedule" && <FormSection title={<span className="sr-only">{t("steps.schedule")}</span>}>
        <Field><FieldLabel htmlFor="event-zone">{t("fieldTimeZone")}</FieldLabel>
          <NativeSelect id="event-zone" className="min-h-11 w-full" value={fields.timeZone} disabled={cancelled} onChange={(e) => {
            const zone = e.target.value, start = fromLocalInput(fields.startsAt, fields.timeZone), end = fromLocalInput(fields.endsAt, fields.timeZone);
            // Keep the same instants when the zone changes, so the wall clock follows the zone and nothing moves silently.
            setNotice(""); setFields((previous) => ({ ...previous, timeZone: zone,
              startsAt: start ? new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" }).format(new Date(start)).replace(" ", "T") : previous.startsAt,
              endsAt: end ? new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" }).format(new Date(end)).replace(" ", "T") : previous.endsAt }));
          }}>{zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}</NativeSelect></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={invalid("start")}><FieldLabel htmlFor="event-start">{t("fieldStart")}</FieldLabel>
            <Input id="event-start" type="datetime-local" className="min-h-11" value={fields.startsAt} required disabled={cancelled} aria-invalid={invalid("start")} onChange={(e) => set("startsAt", e.target.value)} />{message("start", "invalidStart")}</Field>
          <Field data-invalid={invalid("end") ?? invalid("order")}><FieldLabel htmlFor="event-end">{t("fieldEnd")}</FieldLabel>
            <Input id="event-end" type="datetime-local" className="min-h-11" value={fields.endsAt} required disabled={cancelled} aria-invalid={invalid("end") ?? invalid("order")} onChange={(e) => set("endsAt", e.target.value)} />
            {message("end", "invalidEnd")}{message("order", "endBeforeStart")}</Field>
        </div>
        <RepeatFields frequency={fields.repeat} until={fields.until} startDay={fields.startsAt.slice(0, 10)} series={!!series} disabled={cancelled} invalid={shown("until")}
          onFrequency={(value) => set("repeat", value)} onUntil={(value) => set("until", value)} />
        {series && <SeriesDates endpoint={endpoint} eventId={eventId} listHref={listHref} revision={revision} />}
      </FormSection>}
      {step === "access" && <FormSection title={<span className="sr-only">{t("steps.access")}</span>}>
        <Field data-invalid={invalid("join")}><FieldLabel htmlFor="event-join">{t("fieldJoinLink")}</FieldLabel>
          <Input id="event-join" type="url" inputMode="url" className="min-h-11" value={fields.joinUrl} maxLength={2048} placeholder={t("joinPlaceholder")} disabled={cancelled} aria-invalid={invalid("join")} onChange={(e) => set("joinUrl", e.target.value)} />{message("join", "invalidLink")}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field data-invalid={invalid("capacity")}><FieldLabel htmlFor="event-capacity">{t("fieldCapacity")}</FieldLabel>
            <Input id="event-capacity" inputMode="numeric" className="min-h-11" value={fields.capacity} placeholder={t("noLimit")} disabled={cancelled} aria-invalid={invalid("capacity")} onChange={(e) => set("capacity", e.target.value.replace(/\D/g, "").slice(0, 9))} />{message("capacity", "invalidCapacity")}</Field>
          <Field><FieldLabel htmlFor="event-reminder">{t("fieldReminder")}</FieldLabel>
            <NativeSelect id="event-reminder" className="min-h-11 w-full" value={fields.reminder} disabled={cancelled} onChange={(e) => set("reminder", e.target.value)}>
              <option value="">{t("reminderOff")}</option>
              {reminders.map((minutes) => <option key={minutes} value={String(minutes)}>{t("reminderBefore", { minutes })}</option>)}</NativeSelect></Field>
        </div>
        <EventPublicPageField endpoint={endpoint} saved={!!data} disabled={cancelled} />
      </FormSection>}
    </WizardLayout>
    {publishable && <Button type="button" className="min-h-11 w-full lg:hidden" disabled={busy} onClick={() => start("publish")} data-event-phone-publish="">{series ? t("repeat.publish") : t("publish")}</Button>}
    {!cancelled && <StickySaveBar guard={false} dirty={dirty || (!data && touched)} busy={busy && dirty} onSave={() => start("save")} onDiscard={() => { setFields(saved); setError(""); setNotice(""); setTouched(false); }} saveLabel={t("saveDraft")} savingLabel={t("saving")} />}
    <ConfirmDialog tone="destructive" open={confirmCancel} onOpenChange={setConfirmCancel} title={t("cancelTitle")} description={t("cancelBody")} cancelLabel={t("keepEvent")} confirmLabel={t("cancelEvent")} onConfirm={() => cancel()} />
    <ConfirmDialog tone="neutral" open={repeatHelp} onOpenChange={setRepeatHelp} title={t("repeat.change")} description={t("repeat.changeHow")} cancelLabel={t("repeat.close")}
      confirmLabel={t("repeat.endSeries")} onConfirm={() => { setRepeatHelp(false); setAsk("end"); }} />
    <SeriesScopeSheet open={ask !== null} title={ask === "cancel" || ask === "end" ? t("repeat.cancelTitle") : t("repeat.saveTitle")} confirm={ask === "cancel" || ask === "end" ? t("repeat.cancel") : t("repeat.save")}
      destructive={ask === "cancel" || ask === "end"} one={ask === "cancel" || (ask !== "end" && (!series || fields.until === (series.until ?? "")))} onClose={() => setAsk(null)}
      onPreview={(scope) => impactOf(ask ?? "save", scope)}
      onConfirm={(scope) => { const action = ask; setAsk(null); if (action === "cancel" || action === "end") void cancel(scope); else if (action) void run(action, scope); }} />
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
  </EditorShell>;
}
