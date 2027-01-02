/** One event on one screen (founder's drawing, docs/design/reference/events): cover, title and text in place, rows that open drawers, and the visitor's view beside them from 1024px. Built from the shared builder parts (phone sheet, round buttons, choices, autosave) and the installed shadcn parts. */
"use client";
import { DayTimeField } from "@/components/day-time-field";
import { SignInAgainLine } from "@/components/sign-in-again";
import { useEffect, useRef, useState, type ReactNode, useSyncExternalStore } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Ban, Camera, ChevronRight, Clock, Copy, Ellipsis, Eye, Link2, Mail, MapPin, Repeat, Users, UsersRound, type LucideIcon } from "lucide-react";
import { BuilderChoices, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { useAutosave } from "@/components/builder/use-autosave";
import { LinkedRecords } from "@/components/campaigns/linked-records";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { NextStep, NextStepForm, NextStepItems } from "@/components/next-step/next-step";
import { mergedHistoryState } from "@/lib/back-layers";
import type { NextStepAction } from "@/lib/next-step";
import { useCrmRequest } from "@/components/crm/request";
import { EventCommunities, type EventCommunity } from "./event-communities";
import { DatePicker } from "@/components/date-field";
import { EventCoverPicker, type CoverChange } from "@/components/events/event-cover-picker";
import { SeriesDates, SeriesScopeSheet, type SeriesScope } from "@/components/events/event-series";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { CoverArt, DayTile, eventCard, VisitorEvent } from "@/components/events/visitor-event";
import { SourceDrafts } from "@/components/linked-drafts/source-drafts";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { DraftTarget } from "@/lib/linked-drafts";
import { joinParts } from "@/lib/social/join";
import { fieldProblems, followSeries, saveBody, timeZoneOptions, type EventFields } from "@/lib/event-form";
import { latestUntil, monthlyParts, seriesDays, seriesFrequencies, type SeriesFrequency } from "@/lib/event-series";
import { fromLocalInput, toLocalInput, type EventItem } from "@/lib/event-view";
import type { PhoneTone } from "@/lib/phone-apps";
import { tapArea } from "@/lib/tap-area";
import { browserTimeZone } from "@/lib/time-zone";
import { cn } from "@/lib/utils";
import type { SeriesImpact, SeriesInfo } from "@/server/events";
import type { EventPublicPage } from "@/server/public-events";
import { goUp } from "@/lib/go-up";

type SaveResult = { outcome: "ok"; event: EventItem } | { outcome: "full" };
type SeriesChange = { event: EventItem; created: string[]; changed?: number };
type Panel = "cover" | "when" | "repeat" | "place" | "who" | "communities" | "linked" | "posts" | "preview" | null;
const same = (a: EventFields, b: EventFields) => (Object.keys(a) as (keyof EventFields)[]).every((key) => a[key] === b[key]);
const never = () => () => {};
const hidden: EventPublicPage = { listed: false, online: false, showLocation: false, slug: null };

function Row({ icon, tone, title, detail, value, onClick, id }: { icon: LucideIcon; tone: PhoneTone; title: string; detail?: string; value?: string; onClick: () => void; id: string }) {
  return <li className="border-b border-[var(--hv-row-line)] last:border-b-0">
    <button type="button" onClick={onClick} data-event-row={id} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
      <AppTile app={{ icon, tone }} className="size-9" />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium" suppressHydrationWarning>{title}</span>{detail && <span className="block truncate text-xs text-muted-foreground" suppressHydrationWarning>{detail}</span>}</span>
      {value && <span className="shrink-0 text-xs text-muted-foreground">{value}</span>}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </button>
  </li>;
}

export function EventBuilder({ tenantId, ministry, eventId, initial, initialFields, initialPage, listHref, rosterHref, teamHref, copiedJoinLink, intent, communities, nextSteps = [] }: {
  tenantId: string; ministry: { name: string; logoUrl: string | null }; eventId: string; initial: EventItem | null; initialFields: EventFields;
  initialPage: EventPublicPage | null; listHref: string; rosterHref: string | null; /** The event's own page, once it is published. */ teamHref: string;
  /** Duplicate only: the join link carried over from the original, named so it is noticed. */ copiedJoinLink?: string;
  /** Chosen on the event's page: open that question, or where it is listed, straight away. */ intent?: "cancel" | "end" | "share";
  /** The ministry's communities for a saved event; left out where there are none to choose. */ communities?: EventCommunity[];
  /** "Next step" actions this member may take from a saved event. */ nextSteps?: NextStepAction[];
}) {
  const [stepping, setStepping] = useState<NextStepAction | null>(null);
  const t = useTranslations("EventBuilder"), events = useTranslations("Events"), drafts = useTranslations("LinkedDrafts"), format = useFormatter(), locale = useLocale(), request = useCrmRequest(), router = useRouter();
  const [data, setData] = useState<EventItem | null>(initial), [saved, setSaved] = useState(initialFields), [fields, setFields] = useState(initialFields);
  const [page, setPage] = useState<EventPublicPage>(initialPage ?? hidden), [pageBusy, setPageBusy] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [stale, setStale] = useState(false);
  // The words guests read on a cancelled event; optional.
  const [guestNote, setGuestNote] = useState("");
  const [panel, setPanel] = useState<Panel>(intent === "share" ? "who" : null), [coverBusy, setCoverBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(intent === "cancel" && !initial?.series), [endHelp, setEndHelp] = useState(intent === "end" && !!initial?.series);
  const [ask, setAsk] = useState<"save" | "publish" | "cancel" | "end" | null>(intent === "cancel" && initial?.series ? "cancel" : null), [revision, setRevision] = useState(0);
  const [shownIn, setShownIn] = useState(communities ?? []);
  const [info, setInfo] = useState<SeriesInfo | null>(null);
  // The version the next save builds on; a save that is still running has already moved it.
  const current = useRef(initial);
  const keep = (event: EventItem) => { current.current = event; setData(event); };
  const endpoint = `/api/workspaces/${tenantId}/events/${eventId}`, editHref = `${listHref}/${eventId}/edit`;
  const series = data?.series ?? null, cancelled = data?.status === "cancelled", draft = !data || data.status === "draft";
  // How a draft repeats is made into dates when it is published or left, so it can still be changed until then.
  const pendingRepeat = !series && !!fields.repeat;
  const edits = !same({ ...fields, repeat: "", until: "" }, { ...saved, repeat: "", until: "" }), seriesEnd = !!series && fields.until !== saved.until;
  // A draft keeps everything as it is typed, the end of its repeat included; a published series asks first.
  const unsaved = edits || (draft && seriesEnd);
  const dirty = edits || seriesEnd || pendingRepeat;
  const problems = fieldProblems(fields);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy || coverBusy);
  const set = <K extends keyof EventFields>(key: K, value: EventFields[K]) => { setNotice(""); setFields((previous) => ({ ...previous, [key]: value })); };
  /** A new start keeps the event as long as it was. */
  const setStart = (value: string) => setFields((previous) => {
    const before = fromLocalInput(previous.startsAt, previous.timeZone), end = fromLocalInput(previous.endsAt, previous.timeZone), start = fromLocalInput(value, previous.timeZone);
    const endsAt = before && end && start ? toLocalInput(new Date(Date.parse(start) + Date.parse(end) - Date.parse(before)).toISOString(), previous.timeZone) : previous.endsAt;
    return { ...previous, startsAt: value, endsAt };
  });
  const cover = useEventCoverUrl(endpoint, data?.coverFileId ?? null);
  const coverChanged = ({ coverFileId, version }: CoverChange) => { if (current.current) keep({ ...current.current, coverFileId, version }); };

  function fail(result: { status: number; error: string }) { setStale(result.status === 409); setError(result.error); }
  function follow(event: EventItem) { const next = followSeries(fields, event); keep(event); setFields(next.fields); setSaved(next.saved); setRevision((value) => value + 1); }
  const endChange = () => (series && fields.until !== (series.until ?? "") ? { until: fields.until || null } : {});

  /** Stores exactly `sent`; how it repeats is left to `makeSeries`. */
  async function store(sent: EventFields): Promise<EventItem | null> {
    const body = saveBody({ ...sent, repeat: "", until: "" });
    if (!body) return null;
    const now = current.current, version = now?.version ?? 0, input = { version, ...body, location: sent.location.trim() || null };
    // Nothing of a draft is out yet, so all its dates change together.
    const together = now?.series && now.status === "draft" ? now.series : null;
    const result = together
      ? await request<SaveResult>(`${endpoint}/series`, { method: "PUT", body: { ...input, scope: "all", ...(sent.until !== (together.until ?? "") ? { until: sent.until || null } : {}) } })
      : await request<SaveResult>(endpoint, { method: "PUT", body: input });
    if (!result.ok) { fail(result); return null; }
    if (result.data.outcome === "full") { setError(events("capacityBelow")); return null; }
    keep(result.data.event);
    setSaved(sent); setError("");
    if (together) setRevision((value) => value + 1);
    // The new event now has its own address; the screen stays as it is, with whatever is being typed.
    if (!version) window.history.replaceState(mergedHistoryState(window.history.state), "", editHref);
    return result.data.event;
  }
  async function makeSeries(event: EventItem): Promise<EventItem | null> {
    if (event.series || !fields.repeat) return event;
    const result = await request<SeriesChange>(`${endpoint}/series`, { method: "POST", body: { version: event.version, frequency: fields.repeat, until: fields.until || null } });
    if (!result.ok) { fail(result); return null; }
    follow(result.data.event);
    return result.data.event;
  }
  const autosave = useAutosave({ value: fields, dirty: unsaved, enabled: draft && !busy && !problems.includes("until") && !!saveBody({ ...fields, repeat: "", until: "" }), save: async (sent) => !!await store(sent) });

  async function save(scope: SeriesScope = "one"): Promise<EventItem | null> {
    await autosave.settle();
    if (problems.length) { setError(events("fixFields")); return null; }
    const now = current.current;
    if (now && series && scope !== "one") {
      const result = await request<SeriesChange & { outcome: "ok" | "full" }>(`${endpoint}/series`, { method: "PUT", body: { version: now.version, scope, ...saveBody(fields)!, location: fields.location.trim() || null, ...endChange() } });
      if (!result.ok) { fail(result); return null; }
      if (result.data.outcome === "full") { setError(events("capacityBelow")); return null; }
      follow(result.data.event);
      return result.data.event;
    }
    return !now || unsaved ? store(fields) : now;
  }
  async function run(action: "save" | "publish", scope: SeriesScope = "one") {
    setBusy(true); setError(""); setNotice(""); setStale(false);
    let event = await save(scope);
    if (event) event = await makeSeries(event);
    if (event && action === "publish") {
      const result = event.series ? await request<SeriesChange>(`${endpoint}/series`, { method: "PATCH", body: { action: "publish", version: event.version } })
        : await request<EventItem>(endpoint, { method: "PATCH", body: { action: "publish", version: event.version } });
      if (result.ok) { router.replace(teamHref); return; }
      fail(result);
    } else if (event) setNotice(events("savedNotice"));
    setBusy(false);
  }
  /** Changes to one date of a series first ask which dates they are for. */
  function start(action: "save" | "publish") {
    if (series && !draft && (edits || seriesEnd) && saveBody(fields)) setAsk(action);
    else void run(action);
  }
  /** Leaving a draft keeps what was chosen, the repeat included. */
  async function back() {
    if (draft && dirty && !problems.length) {
      setBusy(true);
      let event = await save();
      if (event) event = await makeSeries(event);
      setBusy(false);
      if (!event) return;
      goUp(router, listHref, { saved: true });
      return;
    }
    if (dirty) { setDestination(listHref); return; }
    goUp(router, listHref);
  }
  async function impactOf(action: "save" | "publish" | "cancel" | "end", scope: SeriesScope): Promise<SeriesImpact | null> {
    const cancelling = action === "cancel" || action === "end", body = saveBody(fields), now = current.current;
    if (!now || (!cancelling && !body)) return null;
    const result = await request<{ impact: SeriesImpact }>(`${endpoint}/series`, cancelling
      ? { method: "PATCH", body: { action: "cancel", scope, version: now.version, preview: true } }
      : { method: "PUT", body: { version: now.version, scope, ...body!, location: fields.location.trim() || null, ...endChange(), preview: true } });
    if (!result.ok) { setAsk(null); fail(result); return null; }
    return result.data.impact;
  }
  async function cancel(scope: SeriesScope = "one") {
    const now = current.current;
    if (!now) return;
    setBusy(true); setError(""); setStale(false);
    if (scope === "one") {
      const result = await request<EventItem>(endpoint, { method: "PATCH", body: { action: "cancel", version: now.version, ...(guestNote.trim() ? { message: guestNote.trim() } : {}) } });
      if (result.ok) { keep(result.data); setRevision((value) => value + 1); setNotice(events("cancelledNoticeOwner")); } else fail(result);
    } else {
      const result = await request<SeriesChange>(`${endpoint}/series`, { method: "PATCH", body: { action: "cancel", scope, version: now.version, ...(guestNote.trim() ? { message: guestNote.trim() } : {}) } });
      if (result.ok) { follow(result.data.event); setNotice(events("repeat.cancelled", { count: result.data.changed ?? 0 })); } else fail(result);
    }
    setConfirmCancel(false); setBusy(false);
  }
  const guestField = <div className="grid gap-2"><Label htmlFor="event-guest-note">{events("cancelMessage")}</Label>
    <Textarea id="event-guest-note" maxLength={500} value={guestNote} onChange={(event) => setGuestNote(event.target.value)} /></div>;
  async function listing(only: "listed" | "online" | "showLocation", on: boolean) {
    setPageBusy(true); setError("");
    const result = await request<EventPublicPage>(`${endpoint}/public-page`, { method: "PUT", body: { only, on } });
    if (result.ok) setPage(result.data); else fail(result);
    setPageBusy(false);
  }
  const isSeries = !!series;
  useEffect(() => {
    if (!isSeries) return;
    let live = true;
    void request<{ series: SeriesInfo | null }>(`${endpoint}/series`, { method: "GET" }).then((result) => { if (live && result.ok) setInfo(result.data.series); });
    return () => { live = false; };
  }, [isSeries, endpoint, revision, request]);

  // What the two rows below hold, read again when a drawer closes.
  const [behind, setBehind] = useState<{ linked: string[]; drafts: DraftTarget[] } | null>(null);
  const eventRecord = data?.id, shut = panel === null;
  useEffect(() => {
    if (!eventRecord || !shut) return;
    let live = true;
    void Promise.all([request<{ projects?: { label: string }[] }>(`/api/workspaces/${tenantId}/linked-projects/event/${eventRecord}`, { method: "GET" }),
      request<{ drafts: { target: DraftTarget }[] }>(`/api/workspaces/${tenantId}/linked-drafts?source=event&sourceId=${eventRecord}`, { method: "GET" })])
      .then(([linked, drafts]) => { if (live) setBehind({ linked: linked.ok ? (linked.data.projects ?? []).map((project) => project.label) : [], drafts: drafts.ok ? drafts.data.drafts.map((draft) => draft.target) : [] }); });
    return () => { live = false; };
  }, [eventRecord, shut, tenantId, request]);
  const what = (values: string[]) => (behind ? joinParts(values) || t("nothingYet") : undefined);

  // The zone is named only to someone whose own clock is somewhere else.
  const readerZone = useSyncExternalStore(never, browserTimeZone, () => undefined);
  // Before the page is ready a typed word is replaced by the empty field the server drew, so the words wait until then.
  const hydrated = useHydrated();
  const starts = fromLocalInput(fields.startsAt, fields.timeZone), ends = fromLocalInput(fields.endsAt, fields.timeZone), zone = fields.timeZone;
  const clock = (at: string) => format.dateTime(new Date(at), { hour: "numeric", minute: "2-digit", timeZone: zone });
  const day = starts ? format.dateTime(new Date(starts), { weekday: "long", day: "numeric", month: "long", timeZone: zone }) : t("noDate");
  const hours = starts && ends ? t("hours", { from: clock(starts), to: clock(ends) }) : undefined;
  const first = fields.startsAt.slice(0, 10);
  // What a repeat would make, or the dates the series holds.
  const planned = pendingRepeat && starts && fields.until && !problems.includes("until") ? seriesDays(fields.repeat as SeriesFrequency, first, fields.until, 61) : null;
  const upcoming = series ? (info?.dates.filter((date) => date.status !== "cancelled").length ?? series.dates) : planned?.length ?? 0;
  const tiles = series ? (info?.dates ?? []).map((date) => ({ key: date.id, at: date.startsAt, cancelled: date.status === "cancelled" }))
    : (planned ?? []).map((value) => ({ key: value, at: `${value}T12:00:00Z`, cancelled: false }));
  const tileZone = series ? zone : "UTC";
  const frequencyName = (value: SeriesFrequency) => events(`repeat.${value}`, monthlyParts(first || "2027-01-01", locale));
  const repeatTitle = fields.repeat ? frequencyName(fields.repeat) : t("noRepeat");
  const repeatDetail = !fields.repeat ? undefined : fields.until
    ? t("untilDates", { until: format.dateTime(new Date(`${fields.until}T12:00:00Z`), { day: "numeric", month: "long", timeZone: "UTC" }), count: upcoming })
    : t("noEnd");
  const several = fields.repeat && fields.until ? upcoming : 0;
  const publishLabel = several > 1 ? t("publishDates", { count: several }) : events("publish");
  const place = fields.location.trim() || (fields.joinUrl.trim() || page.online ? t("online") : "");
  const status = cancelled ? events("phases.cancelled") : draft ? (autosave.saving || busy ? t("saving") : autosave.failed ? t("notSaved") : data && !unsaved ? t("draftSaved") : t("draft")) : dirty ? t("unsaved") : t("published");

  const toPublish = draft && !cancelled;
  const primary = <Button type="button" className={cn(builderMainButton, "lg:h-11 lg:w-auto lg:px-6")} disabled={busy || cancelled || (!toPublish && !dirty)} data-event-primary="" data-round=""
    onClick={() => { if (problems.includes("title")) { setError(events("titleRequired")); return; } start(toPublish ? "publish" : "save"); }}>{toPublish ? publishLabel : t("saveChanges")}</Button>;
  const previewButton = <Button type="button" variant="outline" data-round="" className="h-12 rounded-full font-semibold lg:h-11" onClick={() => setPanel("preview")}><Eye aria-hidden="true" />{events("preview")}</Button>;
  const menu = data && <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton className="max-lg:size-[46px] max-lg:before:inset-0" label={events("eventActions")} data-event-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56" sheetTitle={events("eventActions")}>
      {/* A computer has the "Next step" button beside this menu. */}
      <div className="lg:hidden"><NextStepItems actions={nextSteps} onPick={setStepping} /></div>
      {rosterHref && <DropdownMenuItem asChild className="min-h-11"><Link href={rosterHref}><Users aria-hidden="true" />{events("attendees")}</Link></DropdownMenuItem>}
      <DropdownMenuItem asChild className="min-h-11"><Link href={`${listHref}/new?from=${eventId}`}><Copy aria-hidden="true" />{events("duplicate")}</Link></DropdownMenuItem>
      {series && <DropdownMenuItem className="min-h-11" onSelect={() => setEndHelp(true)}><Repeat aria-hidden="true" />{events("repeat.change")}</DropdownMenuItem>}
      {!cancelled && <DropdownMenuItem variant="destructive" className="min-h-11" disabled={busy} onSelect={() => { if (series) setAsk("cancel"); else setConfirmCancel(true); }}><Ban aria-hidden="true" />{events("cancelEvent")}</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>;
  const topMark = useRef<HTMLSpanElement>(null), [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!topMark.current) return;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry!.isIntersecting));
    observer.observe(topMark.current);
    return () => observer.disconnect();
  }, []);

  const backButton = <PhoneRoundButton className="max-lg:size-[46px] max-lg:before:inset-0" label={t("back")} onClick={() => void back()}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></PhoneRoundButton>;

  const visitor = (framed: boolean) => <VisitorEvent framed={framed} cover={<CoverArt seed={eventId} url={data?.coverFileId ? cover.url : null} onError={cover.failed} className="h-44" />} title={fields.title.trim() || events("untitled")}
    ministry={ministry} startsAt={starts} endsAt={ends} timeZone={zone} place={page.online ? t("online") : !fields.location.trim() ? null : page.listed && page.showLocation ? fields.location.trim() : t("shownToMembers")}
    description={fields.description} repeats={fields.repeat ? repeatTitle : undefined}
    dates={tiles.map((date, index) => ({ key: date.key, startsAt: date.at, cancelled: date.cancelled, current: series ? date.key === eventId : index === 0 }))}>
    <div className="grid grid-cols-2 gap-2 pb-3">{[events("going"), events("notGoing")].map((label) => <span key={label} className="grid min-h-12 place-items-center rounded-full border border-border bg-card text-sm font-semibold">{label}</span>)}</div>
  </VisitorEvent>;

  const panels: Record<Exclude<Panel, null>, { title: string; body: ReactNode }> = {
    cover: { title: t("cover"), body: <EventCoverPicker endpoint={endpoint} saved={!!data} coverFileId={data?.coverFileId ?? null} version={data?.version ?? 0} url={cover.url} onUrlFailed={cover.failed}
      onChange={coverChanged} onBusyChange={setCoverBusy} disabled={cancelled} /> },
    when: { title: t("when"), body: <>
      <DayTimeField id="event-start" label={events("fieldStart")} value={fields.startsAt} disabled={cancelled} invalid={problems.includes("start")} onChange={setStart} />
      <DayTimeField id="event-end" label={events("fieldEnd")} value={fields.endsAt} disabled={cancelled} invalid={problems.includes("end") || problems.includes("order")} onChange={(value) => set("endsAt", value)} />
      {problems.includes("order") && <FieldError>{events("endBeforeStart")}</FieldError>}
      <Field><FieldLabel htmlFor="event-zone">{events("fieldTimeZone")}</FieldLabel>
        <NativeSelect id="event-zone" className="w-full" value={zone} disabled={cancelled} onChange={(event) => {
          const next = event.target.value;
          // The same instants, shown on the new zone's clock: nothing moves silently.
          setFields((previous) => { const from = fromLocalInput(previous.startsAt, previous.timeZone), to = fromLocalInput(previous.endsAt, previous.timeZone);
            return { ...previous, timeZone: next, startsAt: from ? toLocalInput(from, next) : previous.startsAt, endsAt: to ? toLocalInput(to, next) : previous.endsAt }; });
        }}>{timeZoneOptions(zone).map((value) => <option key={value} value={value}>{value}</option>)}</NativeSelect></Field>
    </> },
    repeat: { title: t("repeats"), body: <>
      <BuilderChoices id="event-repeat" label={t("repeats")} value={fields.repeat || "never"} disabled={cancelled || !!series} onChange={(value) => set("repeat", value === "never" ? "" : value as SeriesFrequency)}
        options={[{ value: "never", label: t("never") }, ...seriesFrequencies.map((value) => ({ value: value as string, label: frequencyName(value) }))]} />
      {fields.repeat && <Field data-invalid={problems.includes("until") || undefined}><FieldLabel htmlFor="event-until">{events("repeat.until")}</FieldLabel>
        <div className={cn("grid gap-2", fields.until && "grid-cols-[minmax(0,1fr)_auto]")}><DatePicker id="event-until" value={fields.until} min={first || undefined} max={first ? latestUntil(first) : undefined} disabled={cancelled} onChange={(value) => set("until", value)} className="h-12 lg:min-h-12" />
          {fields.until && <Button type="button" variant="outline" data-round="" className="h-12" disabled={cancelled} onClick={() => set("until", "")}>{t("noEnd")}</Button>}</div>
        {problems.includes("until") && <FieldError>{events("repeat.invalidUntil")}</FieldError>}</Field>}
      {series ? <><SeriesDates endpoint={endpoint} eventId={eventId} listHref={listHref} revision={revision} />
        {!cancelled && <Button type="button" variant="outline" className="min-h-11" onClick={() => { setPanel(null); setAsk("end"); }}>{events("repeat.endSeries")}</Button>}</>
        : tiles.length > 1 && <><ul className="flex gap-2 overflow-x-auto pb-1" data-planned-dates="">{tiles.slice(0, 12).map((date, index) => <li key={date.key}><DayTile at={date.at} timeZone={tileZone} current={index === 0} /></li>)}</ul>
          <p className="text-center text-xs text-muted-foreground" role="status">{t("datesAt", { count: tiles.length, time: starts ? clock(starts) : "" })}</p></>}
    </> },
    place: { title: t("place"), body: <>
      <Field><FieldLabel htmlFor="event-location">{t("address")}</FieldLabel><Input id="event-location" value={fields.location} maxLength={240} disabled={cancelled} onChange={(event) => set("location", event.target.value)} /></Field>
      <Field data-invalid={problems.includes("join") || undefined}><FieldLabel htmlFor="event-join">{events("fieldJoinLink")}</FieldLabel>
        <Input id="event-join" type="url" inputMode="url" value={fields.joinUrl} maxLength={2048} placeholder={events("joinPlaceholder")} disabled={cancelled} aria-invalid={problems.includes("join") || undefined} onChange={(event) => set("joinUrl", event.target.value)} />
        {problems.includes("join") && <FieldError>{events("invalidLink")}</FieldError>}</Field>
      <Toggle id="event-online" label={events("publicOnline")} checked={page.online} disabled={!data || cancelled || pageBusy} onChange={(on) => void listing("online", on)} />
      <Toggle id="event-place-public" label={events("publicLocation")} checked={page.showLocation} disabled={!data || cancelled || pageBusy || page.online} onChange={(on) => void listing("showLocation", on)} />
    </> },
    who: { title: t("who"), body: <div className="grid gap-4" data-event-public-page="">
      <Toggle id="event-listed" label={events("publicListed")} checked={page.listed} disabled={!data || cancelled || pageBusy} onChange={(on) => void listing("listed", on)} />
      <Field data-invalid={problems.includes("capacity") || undefined}><FieldLabel htmlFor="event-capacity">{events("fieldCapacity")}</FieldLabel>
        <Input id="event-capacity" inputMode="numeric" value={fields.capacity} placeholder={events("noLimit")} disabled={cancelled} aria-invalid={problems.includes("capacity") || undefined} onChange={(event) => set("capacity", event.target.value.replace(/\D/g, "").slice(0, 9))} />
        {problems.includes("capacity") && <FieldError>{events("invalidCapacity")}</FieldError>}</Field>
    </div> },
    communities: { title: t("showIn"), body: data && <EventCommunities tenantId={tenantId} endpoint={endpoint} value={shownIn} onChange={setShownIn} disabled={cancelled} /> },
    linked: { title: t("linked"), body: data && <LinkedRecords tenantId={tenantId} record={{ kind: "event", id: data.id }} drafts={false} bare /> },
    posts: { title: t("posts"), body: data && <SourceDrafts tenantId={tenantId} source="event" sourceId={data.id} /> },
    preview: { title: events("preview"), body: <div className="overflow-hidden rounded-[20px] border border-border bg-background">{visitor(false)}</div> },
  };
  const open = panel ? panels[panel] : null;

  return <div className="flex min-w-0 flex-col gap-3 pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-6" data-builder-screen="" data-tablet-screen="editor" data-event-builder="">
    {stepping && <NextStepForm tenantId={tenantId} action={stepping} onClose={() => setStepping(null)} />}
    <header className="sticky top-0 z-20 -mx-4 -mt-4 hidden items-center gap-3 border-b border-border bg-background px-6 py-3 lg:flex">
      {backButton}
      <div className="min-w-0 flex-1"><p className="truncate text-base font-semibold">{fields.title.trim() || events("newEvent")}</p><p className="text-xs text-muted-foreground" role="status">{status}</p></div>
      {data && <NextStep tenantId={tenantId} actions={nextSteps} />}
      {menu}{previewButton}{primary}
    </header>
    {/* Phones: Back and the menu lie over the cover and stay at the top of the screen; once the page has moved they get a bar of their own. */}
    <div className="sticky top-4 z-20 -mb-3 h-0 lg:hidden" data-event-top="">
      <div className={cn("absolute -inset-x-4 -top-4 flex items-center justify-between border-b border-transparent px-3 py-3", scrolled && "border-border bg-background")} data-event-top-bar={scrolled ? "solid" : "clear"}>{backButton}{menu}</div>
    </div>
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="relative max-lg:-mx-4 max-lg:-mt-4 lg:overflow-hidden lg:rounded-t-[18px]">
          {/* Leaves the screen with the first bit of scrolling: the sign to give the Back row its bar. */}
          <span ref={topMark} aria-hidden="true" className="absolute top-2 h-px w-px" />
          <CoverArt seed={eventId} url={data?.coverFileId ? cover.url : null} onError={cover.failed} className="h-52 lg:h-44" testId="cover-preview" />
          <Button type="button" variant="secondary" data-round="" onClick={() => setPanel("cover")} disabled={cancelled} data-event-cover="" className="absolute end-3 bottom-8 min-h-11 gap-2 rounded-full border px-4 text-sm font-medium shadow-soft lg:bottom-3"><Camera aria-hidden="true" className="size-5" />{data?.coverFileId ? t("change") : t("addCover")}</Button>
        </div>
        <div className="relative grid gap-1 max-lg:-mx-4 max-lg:-mt-8 max-lg:rounded-t-[25px] max-lg:bg-background max-lg:px-4 max-lg:pt-3 lg:-mt-3 lg:rounded-b-[18px] lg:border lg:border-t-0 lg:border-border lg:bg-card lg:p-3">
          <p className="px-1 text-xs text-muted-foreground lg:hidden" role="status">{status}</p>
          <input id="event-title" aria-label={events("fieldTitle")} placeholder={t("titlePlaceholder")} value={fields.title} maxLength={120} disabled={cancelled} readOnly={!hydrated} onChange={(event) => set("title", event.target.value)}
            className="min-h-11 w-full min-w-0 rounded-md bg-transparent px-1 text-2xl font-bold tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
          <textarea id="event-description" aria-label={events("fieldDescription")} placeholder={events("fieldDescription")} value={fields.description} maxLength={4000} rows={2} disabled={cancelled} readOnly={!hydrated} onChange={(event) => set("description", event.target.value)}
            className="field-sizing-content min-h-11 w-full min-w-0 resize-none rounded-md bg-transparent px-1 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:text-sm" />
        </div>
        {copiedJoinLink && !data && fields.joinUrl === copiedJoinLink && <Alert role="status" data-event-copied-link=""><AlertDescription className="break-all">{events("copiedJoinLink", { link: copiedJoinLink })}</AlertDescription></Alert>}
        {cancelled && <Alert role="status"><AlertDescription>{events("readOnlyCancelled")}</AlertDescription></Alert>}
        <SignInAgainLine>{error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}{stale ? <Button type="button" variant="outline" className="min-h-11" onClick={() => location.reload()}>{events("reload")}</Button>
          : autosave.failed && <Button type="button" variant="outline" className="min-h-11" onClick={autosave.retry}>{t("retry")}</Button>}</AlertDescription></Alert>}</SignInAgainLine>
        {notice && <Alert role="status"><AlertDescription>{notice}</AlertDescription></Alert>}
        <ul className={eventCard}>
          <Row id="when" icon={Clock} tone="rose" title={day} detail={hours && (readerZone && readerZone !== zone ? `${hours} · ${zone}` : hours)} onClick={() => setPanel("when")} />
          <Row id="repeat" icon={Repeat} tone="violet" title={repeatTitle} detail={repeatDetail} onClick={() => setPanel("repeat")} />
          <Row id="place" icon={MapPin} tone="orange" title={place || t("addPlace")} detail={!fields.location.trim() ? undefined : page.listed && page.showLocation ? t("placePublic") : t("placePrivate")} onClick={() => setPanel("place")} />
        </ul>
        <ul className={eventCard}>
          <Row id="who" icon={Users} tone="green" title={t("who")} detail={page.listed ? t("publicMembers") : t("members")} value={fields.capacity ? t("places", { count: Number(fields.capacity) }) : events("noLimit")} onClick={() => setPanel("who")} />
          {data && communities && <Row id="communities" icon={UsersRound} tone="blue" title={t("showIn")} detail={joinParts(shownIn.filter((item) => item.shown).map((item) => item.name)) || t("noCommunity")} onClick={() => setPanel("communities")} />}
        </ul>
        {data && <ul className={eventCard}>
          <Row id="linked" icon={Link2} tone="blue" title={t("linked")} detail={what(behind?.linked ?? [])} onClick={() => setPanel("linked")} />
          <Row id="posts" icon={Mail} tone="violet" title={t("posts")} detail={what((behind?.drafts ?? []).map((target) => drafts(`targets.${target}`)))} onClick={() => setPanel("posts")} />
        </ul>}
      </div>
      <aside aria-label={events("preview")} className="hidden justify-center rounded-[18px] bg-muted p-6 lg:flex">
        <div className="sticky top-24 h-fit w-full max-w-[344px]" data-event-live-preview="">{visitor(true)}</div>
      </aside>
    </div>
    <div className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 gap-2 bg-[linear-gradient(transparent,var(--background)_34%)] px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden">{previewButton}{primary}</div>

    <PhoneSheet open={!!open} onOpenChange={(next) => { if (!next) setPanel(null); }}>
      {open && <PhoneSheetContent fit title={open.title} closeLabel={t("close")} className="overflow-y-auto" data-event-drawer={panel!}>
        <div className={cn("flex flex-col gap-4", panel !== "preview" && builderFields)}>{open.body}
          {panel !== "preview" && panel !== "linked" && panel !== "posts" && <div className="sticky -bottom-6 z-10 -mx-4 -mb-6 bg-[var(--hv-sheet)] px-4 pt-2 pb-6 lg:-bottom-5 lg:-mx-5 lg:-mb-5 lg:px-5 lg:pb-5"><Button type="button" data-round="" className={builderMainButton} onClick={() => setPanel(null)}>{t("done")}</Button></div>}
        </div></PhoneSheetContent>}
    </PhoneSheet>
    <ConfirmDialog tone="destructive" open={confirmCancel} onOpenChange={setConfirmCancel} title={events("cancelTitle")} description={events("cancelBody")} cancelLabel={events("keepEvent")} confirmLabel={events("cancelEvent")} onConfirm={() => cancel()}>{guestField}</ConfirmDialog>
    <ConfirmDialog tone="neutral" open={endHelp} onOpenChange={setEndHelp} title={events("repeat.change")} description={events("repeat.changeHow")} cancelLabel={events("repeat.close")}
      confirmLabel={events("repeat.endSeries")} onConfirm={() => { setEndHelp(false); setAsk("end"); }} />
    <SeriesScopeSheet field={ask === "cancel" || ask === "end" ? guestField : undefined} open={ask !== null} title={ask === "cancel" || ask === "end" ? events("repeat.cancelTitle") : events("repeat.saveTitle")} confirm={ask === "cancel" || ask === "end" ? events("repeat.cancel") : events("repeat.save")}
      destructive={ask === "cancel" || ask === "end"} one={ask === "cancel" || (ask !== "end" && (!series || !seriesEnd))} onClose={() => setAsk(null)}
      onPreview={(scope) => impactOf(ask ?? "save", scope)}
      onConfirm={(scope) => { const action = ask; setAsk(null); if (action === "cancel" || action === "end") void cancel(scope); else if (action) void run(action, scope); }} />
    <ConfirmDialog keepFirst tone="neutral" open={destination !== null} onOpenChange={(next) => { if (!next) setDestination(null); }} title={events("leaveTitle")} description={events("leaveBody")} cancelLabel={events("stay")} confirmLabel={events("leave")} onConfirm={leave} />
  </div>;
}

function Toggle({ id, label, checked, disabled, onChange }: { id: string; label: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void }) {
  return <div className="flex min-h-11 items-center justify-between gap-3"><Label htmlFor={id}>{label}</Label><Switch id={id} className={tapArea.switch} checked={checked} disabled={disabled} onCheckedChange={onChange} /></div>;
}
