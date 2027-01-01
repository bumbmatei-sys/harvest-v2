/** Harvest-owned composition of the shared builder header and autosave, phone drawer, colour tiles, dnd-kit (already used by the builder) and installed shadcn parts (drawings approved 23 Dec 2026, U03-15). No new kit code. */
"use client";
import { DayTimeField } from "@/components/day-time-field";
import { SignInAgainLine } from "@/components/sign-in-again";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, CalendarDays, Check, ChevronRight, Send, Ellipsis, GripVertical, Minus, Plus, Repeat, Settings2, Trash2, X } from "lucide-react";
import { BuilderHeader, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { useAutosave } from "@/components/builder/use-autosave";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useOnce } from "@/hooks/use-once";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { partKinds, partTimes, type PartKind, type ServicePart } from "@/lib/service-order";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-input";
import type { ServiceEventLink, ServiceRecord } from "@/server/services";
import type { ServiceTeam } from "@/lib/service-team";
import { PartFile } from "./part-file";
import { partLook } from "./part-look";
import { NoTeams, ServiceTeamSection } from "./service-team";
import { ShareReach } from "./share-reach";
import { useServiceTime } from "./service-time";

/** A part as edited: `key` follows it through moves (parts are saved as one list and get new ids each time). */
type Part = ServicePart & { key: string };
type Draft = { title: string; startsAt: string; arriveMinutes: number | null; parts: Part[] };
const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const blank = (kind: PartKind): ServicePart => ({ kind, title: "", minutes: 5, who: "", roleId: null, songKey: null, note: "", noteShared: false, fileId: null });
const stored = (draft: Draft) => ({ title: draft.title, startsAt: draft.startsAt, arriveMinutes: draft.arriveMinutes, parts: draft.parts.map(({ kind, title, minutes, who, roleId, songKey, note, noteShared, fileId }) => ({ kind, title, minutes, who, roleId, songKey, note, noteShared, fileId })) });

function PartRow({ part, time, onOpen }: { part: Part; time: string; onOpen: () => void }) {
  const t = useTranslations("Services");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: part.key });
  // Minutes stand on the right, before the handle; the line under the title is who and key.
  const detail = [part.who, part.songKey ? t("inKey", { key: part.songKey }) : ""].filter(Boolean).join(", ");
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-service-part=""
    className={cn("flex min-h-16 items-center gap-1 border-b border-[var(--hv-row-line)] bg-card ps-3 last:border-b-0 lg:gap-2", isDragging && "relative z-10 shadow-lg")}>
    <button type="button" onClick={onOpen} className="flex min-h-16 min-w-0 flex-1 items-center gap-2 py-2.5 text-start lg:gap-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="w-16 shrink-0 whitespace-nowrap lg:w-[4.5rem] text-sm font-semibold tabular-nums text-muted-foreground" data-service-part-time="">{time}</span>
      <AppTile app={partLook[part.kind]} className="size-9" />
      <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[15px] font-medium break-words">{part.title}</span>{detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}</span>
      <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{t("minutes", { count: part.minutes })}</span>
    </button>
    <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("drag", { title: part.title })} className="flex size-11 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
  </li>;
}

/** One service's order: every part's time is worked out from the start and the minutes above it, so moving or changing one moves all after it. */
export function ServiceEditor({ tenantId, service, roles, team, files = [], event: initialLink }: { /** The linked event, read with the page so its line does not arrive later. */ event: ServiceEventLink; tenantId: string; service: ServiceRecord; roles: { id: string; name: string; archived: boolean }[]; team: ServiceTeam; /** Names of the files on parts. */ files?: { id: string; name: string; deleted?: boolean }[] }) {
  const t = useTranslations("Services"), builder = useTranslations("Builder"), common = useTranslations("ComponentsAppShell"), time = useServiceTime(), request = useRequest(), router = useRouter();
  const counter = useRef(0);
  const initial = (): Draft => ({ title: service.title, startsAt: service.startsAt, arriveMinutes: service.arriveMinutes, parts: service.parts.map((part, index) => ({ ...part, key: `p${index}` })) });
  const [draft, setDraft] = useState<Draft>(initial), [savedText, setSavedText] = useState(() => JSON.stringify(stored(initial())));
  const version = useRef(service.version);
  const [conflict, setConflict] = useState(false), [error, setError] = useState("");
  // Sharing: the version the team sees, and what the last share said about who heard.
  const [sharedVersion, setSharedVersion] = useState(service.sharedAt ? service.sharedVersion : null), [current, setCurrent] = useState(service.version), [sharing, setSharing] = useState(false), [told, setTold] = useState("");
  const [editing, setEditing] = useState<{ part: Part; was: Part; fresh: boolean } | null>(null), [details, setDetails] = useState<Omit<Draft, "parts" | "startsAt"> & { starts: string }>({ title: "", arriveMinutes: null, starts: "" }), [panel, setPanel] = useState<"menu" | "details" | "order" | "event" | null>(null);
  const [fileNames, setFileNames] = useState<Record<string, string>>(() => Object.fromEntries(files.map((file) => [file.id, file.deleted ? t("fileDeleted") : file.name])));
  // The linked event and the ones to choose from (none where events are off).
  const [link, setLink] = useState(initialLink);
  const [orderName, setOrderName] = useState(""), [confirming, setConfirming] = useState(false);
  const orderOnce = useOnce(), answers = useTranslations("SaveAnswer");
  const [reaching, setReaching] = useState(false), [newTeam, setNewTeam] = useState(false);
  const base = `/workspaces/${tenantId}/services`, endpoint = `/api/workspaces/${tenantId}/services/${service.id}`;

  const value = stored(draft), dirty = JSON.stringify(value) !== savedText;
  const latest = useRef(value), savedRef = useRef(savedText);
  useEffect(() => { latest.current = value; savedRef.current = savedText; });
  // One save after another, whoever asks: two at once would carry the same version and refuse each other.
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const store = (next: typeof value) => {
    queue.current = queue.current.catch(() => false).then(() => JSON.stringify(next) === savedRef.current ? true : put(next));
    return queue.current;
  };
  const put = async (next: typeof value): Promise<boolean> => {
    const result = await request<{ version: number }>(endpoint, { method: "PUT", body: { ...next, version: version.current } });
    // A file this person may not put back (Undo brings one with its part): the part stays without it and the rest is saved.
    if (!result.ok && result.details?.reason === "files") {
      const refused = new Set(String(result.details.files).split(","));
      if (next.parts.some((part) => part.fileId && refused.has(part.fileId))) {
        const without = <T extends { fileId: string | null }>(parts: T[]) => parts.map((part) => part.fileId && refused.has(part.fileId) ? { ...part, fileId: null } : part);
        setDraft((current) => ({ ...current, parts: without(current.parts) }));
        // A part's open window loses it too: it must not go on showing a file the part no longer has.
        setEditing((current) => current && { ...current, part: without([current.part])[0]!, was: without([current.was])[0]! });
        for (const id of refused) notify.error(t("fileNotPutBack", { name: fileNames[id] ?? t("fileUnnamed") }));
        return put({ ...next, parts: without(next.parts) });
      }
    }
    if (!result.ok) { if (result.status === 409) setConflict(true); setError(result.error); return false; }
    version.current = result.data.version; setCurrent(result.data.version); setTold(""); savedRef.current = JSON.stringify(next); setSavedText(savedRef.current); setError("");
    return true;
  };
  const autosave = useAutosave({ value, dirty, enabled: !conflict && value.title.trim() !== "", save: store });
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || autosave.saving);
  // A page brought back from the router's memory (Back, then Forward) may hold an old order: read it again as the editor opens.
  const untouched = useRef(true);
  useEffect(() => { untouched.current = JSON.stringify(stored(initial())) === JSON.stringify(value); });
  useEffect(() => {
    let cancelled = false;
    void request<{ service: ServiceRecord }>(endpoint, { method: "GET" }).then((result) => {
      if (cancelled || !result.ok || result.data.service.version <= version.current || !untouched.current) return;
      const now = result.data.service;
      version.current = now.version; setCurrent(now.version); setSharedVersion(now.sharedAt ? now.sharedVersion : null);
      // A part that is unchanged keeps its key, so a drawer already open on it still finds it.
      setDraft((old) => {
        const free = [...old.parts];
        const parts = now.parts.map((part, index) => {
          const at = free.findIndex((other) => JSON.stringify(stored({ ...old, parts: [other] }).parts[0]) === JSON.stringify(part));
          return { ...part, key: at >= 0 ? free.splice(at, 1)[0]!.key : `r${index}` };
        });
        const next = { title: now.title, startsAt: now.startsAt, arriveMinutes: now.arriveMinutes, parts };
        setSavedText(JSON.stringify(stored(next)));
        return next;
      });
    });
    return () => { cancelled = true; };
    // Once, as the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function chooseEvent(eventId: string | null) {
    setError("");
    const result = await request(`${endpoint}/event`, { method: "PUT", body: { eventId } });
    if (!result.ok) { setError(result.error); return; }
    setLink((old) => ({ ...old, event: old.choices.find((choice) => choice.id === eventId) ?? null }));
    setPanel(null);
  }
  const { starts, ends } = partTimes(draft.startsAt, draft.parts);
  // An arrow key scrolls at once: with a gliding page, letting go before it has settled would leave the row where it was.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, scrollBehavior: "auto" }));
  const set = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }));
  const move = (from: number, to: number) => set({ parts: arrayMove(draft.parts, from, to) });
  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    move(draft.parts.findIndex((part) => part.key === active.id), draft.parts.findIndex((part) => part.key === over.id));
  }
  const openPart = (part: Part, fresh: boolean) => setEditing({ part, was: part, fresh });
  const add = () => openPart({ ...blank("song"), key: `n${++counter.current}` }, true);
  const change = (next: Partial<Part>) => setEditing((current) => current && { ...current, part: { ...current.part, ...next } });
  const tidy = (part: Part): Part => ({ ...part, title: part.title.trim(), who: part.who.trim(), songKey: part.kind === "song" ? part.songKey?.trim() || null : null, note: part.note.trim() });
  /** The list with the drawer's part in it (an emptied title keeps the old one out of it). */
  function kept() {
    if (!editing) return draft.parts;
    const part = tidy(editing.part);
    if (!part.title) return draft.parts;
    // A newer version read meanwhile may no longer hold this part: what was typed stays, at the end, rather than going without a word.
    return editing.fresh || position < 0 ? [...draft.parts, part] : draft.parts.map((other) => other.key === part.key ? part : other);
  }
  /** Only the drawer's own button keeps what was typed; closing it any other way discards (it asks first when there is something to lose). */
  function keep() { set({ parts: kept() }); setEditing(null); }
  function shift(by: 1 | -1) { set({ parts: arrayMove(kept(), position, position + by) }); setEditing(null); }
  function remove(part: Part) {
    const at = draft.parts.findIndex((other) => other.key === part.key), removed = draft.parts[at];
    if (!removed) { setEditing(null); return; }
    set({ parts: draft.parts.filter((other) => other.key !== part.key) });
    setEditing(null);
    // Undo puts this one part back into the list as it is by then.
    notify.success(t("removed"), { action: { label: t("undo"), onClick: () => setDraft((current) => current.parts.some((other) => other.key === removed.key) ? current
      : { ...current, parts: [...current.parts.slice(0, at), removed, ...current.parts.slice(at)] }) } });
  }
  /** What is on the screen is stored before anything is made from the server's copy; false when it could not be. */
  async function saveNow() {
    await autosave.settle();
    const now = latest.current;
    return JSON.stringify(now) === savedRef.current || await store(now);
  }
  async function saveOrder() {
    setError("");
    if (!(await saveNow())) return;
    const result = await request(`/api/workspaces/${tenantId}/service-orders`, { method: "POST", headers: { "Idempotency-Key": orderOnce.key({ name: orderName.trim(), version: version.current }) }, body: { name: orderName.trim(), serviceId: service.id } });
    if (!result.ok) { setError(orderOnce.answered(result) ? answers("maybeSavedSafe") : result.error); return; }
    orderOnce.answered(result);
    setPanel(null); notify.success(t("orderSaved"));
  }
  async function share() {
    setReaching(false); setSharing(true); setError("");
    if (!(await saveNow())) { setSharing(false); return; }
    // What was sent, not what is saved by the time the answer comes: a change made meanwhile is still to be shared.
    const sent = version.current;
    const result = await request<{ notified: number; others: string[] }>(`${endpoint}/share`, { method: "POST", body: { version: sent } });
    setSharing(false);
    if (!result.ok) { if (result.status === 409) setConflict(true); setError(result.error); return; }
    setSharedVersion(sent);
    setTold([t("notified", { count: result.data.notified }), result.data.others.length ? t("seesUnderServing", { names: result.data.others.join(", "), count: result.data.others.length }) : ""].filter(Boolean).join(" "));
  }
  /** The drawer that says who hears of it, read after what is on the screen is stored. */
  async function openShare() {
    setError("");
    if (!(await saveNow())) return;
    router.refresh(); setReaching(true);
  }
  const [opened, setOpened] = useState(details);
  function openDetails() { const now = { title: draft.title, arriveMinutes: draft.arriveMinutes, starts: toZonedInput(draft.startsAt, time.zone) }; setOpened(now); setDetails(now); setPanel("details"); }
  const detailsDirty = panel === "details" && JSON.stringify(details) !== JSON.stringify(opened);
  // Words typed in an open drawer are not on the order yet, so nothing saves them: a reload or a closed tab asks first. Back stays the drawer's own.
  const unkept = detailsDirty || Boolean(editing && JSON.stringify(editing.part) !== JSON.stringify(editing.was));
  useEffect(() => {
    if (!unkept) return;
    const ask = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unkept]);
  function keepDetails() {
    // Only what was changed here: a newer name or time read since the drawer opened stays.
    const was = opened, starts = details.starts !== was.starts ? fromZonedInput(details.starts, time.zone) : null;
    set({ ...(details.title !== was.title ? { title: details.title } : {}), ...(details.arriveMinutes !== was.arriveMinutes ? { arriveMinutes: details.arriveMinutes } : {}), ...(starts ? { startsAt: starts } : {}) });
    setPanel(null);
  }
  async function destroy() {
    const result = await request(endpoint, { method: "DELETE" });
    if (!result.ok) return result.error;
    router.push(base); router.refresh();
  }

  const position = editing ? draft.parts.findIndex((part) => part.key === editing.part.key) : -1;
  const savedNote = autosave.saving ? t("saving") : dirty ? "" : t("saved");
  const date = <span className={cn("shrink-0", savedNote && "after:ms-1.5 after:content-['·']")}>{time.day(draft.startsAt, { day: "numeric", month: "long" })}</span>;
  const more = <PhoneRoundButton label={t("more")} onClick={() => setPanel("menu")} data-service-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  const upToDate = sharedVersion === current && !dirty;
  const shareButton = (className: string) => <Button type="button" data-round="" className={className} disabled={sharing || upToDate || conflict} onClick={() => void openShare()} data-service-share="">
    {upToDate ? <><Check aria-hidden="true" />{t("shared")}</> : <><Send aria-hidden="true" />{t(sharedVersion === null ? "share" : "shareChanges")}</>}</Button>;
  const addButton = <button type="button" onClick={add} disabled={draft.parts.length >= 100} data-service-add="" className="flex min-h-13 w-full items-center gap-3 border-t border-[var(--hv-row-line)] px-4 text-start text-sm font-semibold text-[var(--hv-blue)] outline-none first:border-t-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-45 dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))]"><Plus aria-hidden="true" className="size-5" />{t("addPart")}</button>;

  return <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3 pb-28 lg:max-w-6xl lg:p-6 lg:pb-10" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="editor" data-service-editor="">
    <div className="contents lg:hidden"><BuilderHeader title={draft.title} status={date} savedNote={savedNote} backHref={base} menu={more} onRetry={autosave.failed ? autosave.retry : undefined} /></div>
    <div className="hidden items-center justify-between gap-3 lg:flex">
      <div className="min-w-0"><h1 className="truncate text-2xl font-bold tracking-tight">{draft.title}</h1><p className="flex items-center gap-1.5 text-sm text-muted-foreground">{date}<span role="status">{savedNote}</span>{autosave.failed && !conflict && <Button type="button" variant="link" size="sm" className="h-auto p-0 font-semibold text-foreground underline underline-offset-2" data-builder-retry="" onClick={autosave.retry}>{builder("retry")}</Button>}</p></div>
      <div className="flex shrink-0 items-center gap-2">{more}{shareButton("h-11 rounded-full px-6 text-[15px] font-semibold")}</div>
    </div>
    {told && <p role="status" className="rounded-2xl border px-4 py-3 text-sm" data-service-told="">{told}</p>}
    {conflict ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm"><span>{t("changedElsewhere")}</span><Button type="button" data-round="" className="min-h-11" onClick={() => window.location.reload()}>{t("reload")}</Button></div>
      : error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {link.event && <Link href={`/workspaces/${tenantId}/events/${link.event.id}`} prefetch={false} data-service-event=""
      className="flex min-h-11 items-center gap-2 rounded-2xl border bg-card px-4 py-2 text-sm shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <CalendarDays aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{t("eventLine", { title: link.event.title, day: time.day(link.event.startsAt) })}</span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></Link>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
    <div className="flex min-w-0 flex-col gap-3">
    <p className="flex justify-between px-1 text-sm text-muted-foreground" data-service-span=""><span>{t("startsAt", { time: time.clock(draft.startsAt) })}</span><span>{t("endsAt", { time: time.clock(ends) })}</span></p>
    <div className={card}>
      <DndContext id="service-order" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
        <SortableContext items={draft.parts.map((part) => part.key)} strategy={verticalListSortingStrategy}>
          <ol aria-label={t("order")}>{draft.parts.map((part, index) => <PartRow key={part.key} part={part} time={time.clock(starts[index]!)} onOpen={() => openPart(part, false)} />)}</ol>
        </SortableContext>
      </DndContext>
      {addButton}
    </div>
    </div>
    <ServiceTeamSection tenantId={tenantId} serviceId={service.id} title={draft.title} team={team} onBeforeChange={saveNow}
      newTeam={newTeam} onNewTeam={setNewTeam}
      times={{ startsAt: new Date(Date.parse(draft.startsAt) - (draft.arriveMinutes ?? 0) * 60_000).toISOString(), endsAt: new Date(Math.max(new Date(ends).getTime(), Date.parse(draft.startsAt) + 15 * 60_000)).toISOString() }} />
    </div>

    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--hv-row-line)] bg-background px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden">{shareButton(builderMainButton)}</div>

    <PhoneSheet open={reaching} onOpenChange={setReaching}>
      {reaching && <PhoneSheetContent fit title={t("share")} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-service-share-drawer="">
        {team.teams.length > 0 || team.slots.length > 0
          ? <><ShareReach reach={team.reach} />
            <Button type="button" data-round="" className={builderMainButton} disabled={sharing} onClick={() => void share()} data-service-share-confirm=""><Send aria-hidden="true" />{t(sharedVersion === null ? "share" : "shareChanges")}</Button></>
          : <NoTeams onNewTeam={() => { setReaching(false); setNewTeam(true); }} />}
      </PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(editing)} onOpenChange={(open) => { if (!open) setEditing(null); }}>
      {editing && <PhoneSheetContent fit title={editing.fresh ? t("addPart") : t("editPart")} closeLabel={common("phoneBack")} className="overflow-y-auto" data-service-part-drawer="" dirty={JSON.stringify(editing.part) !== JSON.stringify(editing.was)}>
        <form className={cn("flex flex-col gap-2 pt-1 [&_[data-slot=label]]:gap-1.5", builderFields)} onSubmit={(event) => { event.preventDefault(); keep(); }}>
          <div role="radiogroup" aria-label={t("kind")} className="grid grid-cols-5 gap-1.5">
            {partKinds.map((kind) => <button key={kind} type="button" role="radio" aria-checked={editing.part.kind === kind} onClick={() => change({ kind })}
              className="flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-2xl text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-selected">
              <AppTile app={partLook[kind]} className="size-9" />{t(`kinds.${kind}`)}</button>)}
          </div>
          {/* Two rows of two, a song's key beside its title and the team beside who does it, so the fullest part still fits a phone with nothing under Done. */}
          <div className="flex gap-3">
            <Label className="flex min-w-0 flex-1 flex-col items-stretch gap-2">{t("partTitle")}<Input value={editing.part.title} maxLength={120} onChange={(event) => change({ title: event.target.value })} /></Label>
            {editing.part.kind === "song" && <Label className="flex w-20 flex-col items-stretch gap-2">{t("songKey")}<Input value={editing.part.songKey ?? ""} maxLength={8} onChange={(event) => change({ songKey: event.target.value })} /></Label>}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span id="service-minutes" className="text-sm font-medium">{t("minutesLabel")}</span>
            <span className="flex items-center gap-2">
              <Button type="button" variant="secondary" data-round="" className="size-11 rounded-full" aria-label={t("fewer")} disabled={editing.part.minutes <= 0} onClick={() => change({ minutes: editing.part.minutes - 1 })}><Minus aria-hidden="true" /></Button>
              <Input type="number" inputMode="numeric" min={0} max={600} value={editing.part.minutes} aria-labelledby="service-minutes" className="w-20 text-center" onChange={(event) => change({ minutes: Math.min(600, Math.max(0, Math.round(Number(event.target.value) || 0))) })} />
              <Button type="button" variant="secondary" data-round="" className="size-11 rounded-full" aria-label={t("moreMinutes")} disabled={editing.part.minutes >= 600} onClick={() => change({ minutes: editing.part.minutes + 1 })}><Plus aria-hidden="true" /></Button>
            </span>
          </div>
          <div className="flex gap-3">
            <Label className="flex min-w-0 flex-1 flex-col items-stretch gap-2">{t("who")}<Input value={editing.part.who} maxLength={120} onChange={(event) => change({ who: event.target.value })} /></Label>
            {roles.length > 0 && <Label className="flex min-w-0 flex-1 flex-col items-stretch gap-2 [&>div]:w-full">{t("team")}<NativeSelect value={editing.part.roleId ?? ""} onChange={(event) => change({ roleId: event.target.value || null })}>
              <NativeSelectOption value="">{t("noTeam")}</NativeSelectOption>{roles.filter((role) => !role.archived || editing.part.roleId === role.id).map((role) => <NativeSelectOption key={role.id} value={role.id}>{role.archived ? t("archivedTeam", { name: role.name }) : role.name}</NativeSelectOption>)}
            </NativeSelect></Label>}
          </div>
          <PartFile tenantId={tenantId} fileId={editing.part.fileId} name={editing.part.fileId ? fileNames[editing.part.fileId] ?? null : null}
            onChange={(fileId, name) => { if (fileId && name) setFileNames((old) => ({ ...old, [fileId]: name })); change({ fileId }); }}
            // Right under the note it speaks of: the file is shared with the team either way.
            under={<Label className="flex min-h-11 items-center justify-between gap-3">{t("teamCanSee")}<Switch checked={editing.part.noteShared} onCheckedChange={(noteShared) => change({ noteShared })} /></Label>}>
            <Label className="flex flex-col items-stretch gap-2">{t("note")}<Textarea rows={2} className="min-h-16! resize-none" value={editing.part.note} maxLength={2000} onChange={(event) => change({ note: event.target.value })} /></Label>
          </PartFile>
          {!editing.fresh && <div className="mb-5 grid grid-cols-3 gap-2" data-service-part-actions="">
            <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full px-2" disabled={position <= 0} onClick={() => shift(-1)}><ArrowUp aria-hidden="true" />{t("moveUp")}</Button>
            <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full px-2" disabled={position < 0 || position === draft.parts.length - 1} onClick={() => shift(1)}><ArrowDown aria-hidden="true" />{t("moveDown")}</Button>
            <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full px-2 text-destructive" onClick={() => remove(editing.part)}><Trash2 aria-hidden="true" />{t("removePart")}</Button>
          </div>}
          {/* Only the main button stays in view; everything else scrolls above it. */}
          <div className="sticky bottom-0 -mb-2 bg-[var(--hv-sheet)] pt-1 pb-2 before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-5 before:bg-[linear-gradient(transparent,var(--hv-sheet))]">
            <Button type="submit" data-round="" className={builderMainButton} disabled={!editing.part.title.trim()}>{editing.fresh ? t("addToService") : t("done")}</Button>
          </div>
        </form>
      </PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={panel !== null} onOpenChange={(open) => { if (!open) setPanel(null); }}>
      {panel && <PhoneSheetContent fit title={panel === "details" ? t("details") : panel === "order" ? t("saveAsOrder") : panel === "event" ? t("linkEvent") : draft.title} closeLabel={common("phoneBack")} className="overflow-y-auto" dirty={detailsDirty || (panel === "order" && orderName !== draft.title)}>
        {panel === "menu" && <div className="flex flex-col">
          <button type="button" className={phoneSheetOption} onClick={openDetails}><Settings2 aria-hidden="true" />{t("details")}</button>
          {draft.parts.length > 0 && <button type="button" className={phoneSheetOption} onClick={() => { setOrderName(draft.title); setPanel("order"); }}><Repeat aria-hidden="true" />{t("saveAsOrder")}</button>}
          {(link.choices.length > 0 || link.event) && <button type="button" className={phoneSheetOption} onClick={() => setPanel("event")}><CalendarDays aria-hidden="true" />{t("linkEvent")}</button>}
          <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => { setPanel(null); setConfirming(true); }}><Trash2 aria-hidden="true" />{t("delete")}</button>
        </div>}
        {panel === "event" && <div className="flex flex-col">
          <SignInAgainLine>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</SignInAgainLine>
          {link.event && <button type="button" className={phoneSheetOption} onClick={() => void chooseEvent(null)}><X aria-hidden="true" />{t("noEvent")}</button>}
          {link.choices.map((choice) => <button key={choice.id} type="button" className={phoneSheetOption} aria-pressed={link.event?.id === choice.id} onClick={() => void chooseEvent(choice.id)}>
            {link.event?.id === choice.id ? <Check aria-hidden="true" /> : <CalendarDays aria-hidden="true" />}<span className="min-w-0 truncate">{t("eventChoice", { title: choice.title, day: time.day(choice.startsAt) })}</span></button>)}
        </div>}
        {panel === "details" && <form className={cn("flex flex-col gap-4 pt-1", builderFields)} onSubmit={(event) => { event.preventDefault(); keepDetails(); }}>
          <Label className="flex flex-col items-stretch gap-2">{t("name")}<Input value={details.title} maxLength={120} onChange={(event) => setDetails({ ...details, title: event.target.value })} /></Label>
          <DayTimeField id="service-details-starts" label={t("starts")} value={details.starts} onChange={(starts) => setDetails({ ...details, starts })} />
          <Label className="flex flex-col items-stretch gap-2">{t("arriveBefore")}<Input type="number" inputMode="numeric" min={0} max={600} value={details.arriveMinutes ?? ""} onChange={(event) => setDetails({ ...details, arriveMinutes: event.target.value === "" ? null : Math.min(600, Math.max(0, Math.round(Number(event.target.value)))) })} /></Label>
          <Button type="submit" data-round="" className={builderMainButton} disabled={!details.title.trim()}>{t("done")}</Button>
        </form>}
        {panel === "order" && <form className={cn("flex flex-col gap-4 pt-1", builderFields)} onSubmit={(event) => { event.preventDefault(); if (orderName.trim()) void saveOrder(); }}>
          <SignInAgainLine>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</SignInAgainLine>
          <Label className="flex flex-col items-stretch gap-2">{t("orderName")}<Input value={orderName} maxLength={120} onChange={(event) => setOrderName(event.target.value)} /></Label>
          <Button type="submit" data-round="" className={builderMainButton} disabled={!orderName.trim()}>{t("saveAsOrder")}</Button>
        </form>}
      </PhoneSheetContent>}
    </PhoneSheet>
    <ConfirmDialog tone="neutral" open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("stay")} confirmLabel={t("leave")} onConfirm={leave} />
    <ConfirmDialog open={confirming} onOpenChange={setConfirming} tone="destructive" title={t("deleteTitle")} description={t("deleteBody")} confirmLabel={t("delete")} cancelLabel={t("keep")} onConfirm={destroy} />
  </div>;
}
