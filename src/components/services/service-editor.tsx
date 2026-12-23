/** Harvest-owned composition of the shared builder header and autosave, phone drawer, colour tiles, dnd-kit (already used by the builder) and installed shadcn parts (drawings approved 23 Dec 2026, U03-15). No new kit code. */
"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Ellipsis, GripVertical, Minus, Plus, Repeat, Settings2, Trash2 } from "lucide-react";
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
import { useRequest } from "@/hooks/use-request";
import { partKinds, partTimes, type PartKind, type ServicePart } from "@/lib/service-order";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-input";
import type { ServiceRecord } from "@/server/services";
import type { ServiceTeam } from "@/lib/service-team";
import { partLook } from "./part-look";
import { ServiceTeamSection } from "./service-team";
import { useServiceTime } from "./service-time";

/** A part as edited: `key` follows it through moves (parts are saved as one list and get new ids each time). */
type Part = ServicePart & { key: string };
type Draft = { title: string; startsAt: string; arriveMinutes: number | null; parts: Part[] };
const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const blank = (kind: PartKind): ServicePart => ({ kind, title: "", minutes: 5, who: "", roleId: null, songKey: null, note: "", noteShared: false });
const stored = (draft: Draft) => ({ title: draft.title, startsAt: draft.startsAt, arriveMinutes: draft.arriveMinutes, parts: draft.parts.map(({ kind, title, minutes, who, roleId, songKey, note, noteShared }) => ({ kind, title, minutes, who, roleId, songKey, note, noteShared })) });

function PartRow({ part, time, onOpen }: { part: Part; time: string; onOpen: () => void }) {
  const t = useTranslations("Services");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: part.key });
  // The title has the line to itself; minutes, who and key are under it.
  const detail = [t("minutes", { count: part.minutes }), part.who, part.songKey ? t("inKey", { key: part.songKey }) : ""].filter(Boolean).join(", ");
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-service-part=""
    className={cn("flex min-h-16 items-center gap-2 border-b border-[var(--hv-row-line)] bg-card ps-3 last:border-b-0", isDragging && "relative z-10 shadow-lg")}>
    <button type="button" onClick={onOpen} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="w-[4.5rem] shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-muted-foreground" data-service-part-time="">{time}</span>
      <AppTile app={partLook[part.kind]} className="size-9" />
      <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[15px] font-medium break-words">{part.title}</span><span className="block truncate text-xs text-muted-foreground">{detail}</span></span>
    </button>
    <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("drag", { title: part.title })} className="flex size-11 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
  </li>;
}

/** One service's order: every part's time is worked out from the start and the minutes above it, so moving or changing one moves all after it. */
export function ServiceEditor({ tenantId, service, roles, team }: { tenantId: string; service: ServiceRecord; roles: { id: string; name: string }[]; team: ServiceTeam }) {
  const t = useTranslations("Services"), common = useTranslations("ComponentsAppShell"), time = useServiceTime(), request = useRequest(), router = useRouter();
  const counter = useRef(0);
  const initial = (): Draft => ({ title: service.title, startsAt: service.startsAt, arriveMinutes: service.arriveMinutes, parts: service.parts.map((part, index) => ({ ...part, key: `p${index}` })) });
  const [draft, setDraft] = useState<Draft>(initial), [savedText, setSavedText] = useState(() => JSON.stringify(stored(initial())));
  const version = useRef(service.version);
  const [conflict, setConflict] = useState(false), [error, setError] = useState("");
  const [editing, setEditing] = useState<{ part: Part; fresh: boolean } | null>(null), [panel, setPanel] = useState<"menu" | "details" | "order" | null>(null);
  const [orderName, setOrderName] = useState(""), [confirming, setConfirming] = useState(false);
  const base = `/workspaces/${tenantId}/services`, endpoint = `/api/workspaces/${tenantId}/services/${service.id}`;

  const value = stored(draft), dirty = JSON.stringify(value) !== savedText;
  const autosave = useAutosave({ value, dirty, enabled: !conflict && value.title.trim() !== "", save: async (next) => {
    const result = await request<{ version: number }>(endpoint, { method: "PUT", body: { ...next, version: version.current } });
    if (!result.ok) { if (result.status === 409) setConflict(true); setError(result.error); return false; }
    version.current = result.data.version; setSavedText(JSON.stringify(next)); setError("");
    return true;
  } });
  const { starts, ends } = partTimes(draft.startsAt, draft.parts);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const set = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }));
  const move = (from: number, to: number) => set({ parts: arrayMove(draft.parts, from, to) });
  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    move(draft.parts.findIndex((part) => part.key === active.id), draft.parts.findIndex((part) => part.key === over.id));
  }
  const add = () => setEditing({ fresh: true, part: { ...blank("song"), key: `n${++counter.current}` } });
  const change = (next: Partial<Part>) => setEditing((current) => current && { ...current, part: { ...current.part, ...next } });
  /** A part in its drawer joins the list only when it has a title; an existing one changes as the drawer is closed. */
  function keep() {
    if (!editing) return;
    const part = { ...editing.part, title: editing.part.title.trim(), who: editing.part.who.trim(), songKey: editing.part.kind === "song" ? editing.part.songKey?.trim() || null : null, note: editing.part.note.trim() };
    if (part.title) set({ parts: editing.fresh ? [...draft.parts, part] : draft.parts.map((other) => other.key === part.key ? part : other) });
    setEditing(null);
  }
  function remove(part: Part) {
    const before = draft.parts;
    set({ parts: before.filter((other) => other.key !== part.key) });
    setEditing(null);
    notify.success(t("removed"), { action: { label: t("undo"), onClick: () => set({ parts: before }) } });
  }
  async function saveOrder() {
    await autosave.settle();
    const result = await request(`/api/workspaces/${tenantId}/service-orders`, { method: "POST", body: { name: orderName.trim(), serviceId: service.id } });
    if (!result.ok) { setError(result.error); return; }
    setPanel(null); notify.success(t("orderSaved"));
  }
  async function destroy() {
    const result = await request(endpoint, { method: "DELETE" });
    if (!result.ok) return result.error;
    router.push(base); router.refresh();
  }

  const position = editing ? draft.parts.findIndex((part) => part.key === editing.part.key) : -1;
  const savedNote = autosave.saving ? t("saving") : dirty ? "" : t("saved");
  const date = <span className="shrink-0">{time.day(draft.startsAt, { day: "numeric", month: "long" })}</span>;
  const more = <PhoneRoundButton label={t("more")} onClick={() => setPanel("menu")} data-service-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  const addButton = <button type="button" onClick={add} disabled={draft.parts.length >= 100} data-service-add="" className="flex min-h-13 w-full items-center gap-3 border-t border-[var(--hv-row-line)] px-4 text-start text-sm font-semibold text-[var(--hv-blue)] outline-none first:border-t-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-45 dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))]"><Plus aria-hidden="true" className="size-5" />{t("addPart")}</button>;

  return <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-3 pb-10 lg:max-w-6xl lg:p-6" data-phone-fullscreen="" data-builder-screen="" data-service-editor="">
    <div className="contents lg:hidden"><BuilderHeader title={draft.title} status={date} savedNote={savedNote} backHref={base} menu={more} onRetry={autosave.failed ? autosave.retry : undefined} /></div>
    <div className="hidden items-center justify-between gap-3 lg:flex">
      <div className="min-w-0"><h1 className="truncate text-2xl font-bold tracking-tight">{draft.title}</h1><p className="flex gap-3 text-sm text-muted-foreground">{date}<span role="status">{savedNote}</span></p></div>
      {more}
    </div>
    {conflict ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm"><span>{t("changedElsewhere")}</span><Button type="button" data-round="" className="min-h-11" onClick={() => window.location.reload()}>{t("reload")}</Button></div>
      : error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
    <div className="flex min-w-0 flex-col gap-3">
    <p className="flex justify-between px-1 text-sm text-muted-foreground" data-service-span=""><span>{t("startsAt", { time: time.clock(draft.startsAt) })}</span><span>{t("endsAt", { time: time.clock(ends) })}</span></p>
    <div className={card}>
      <DndContext id="service-order" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
        <SortableContext items={draft.parts.map((part) => part.key)} strategy={verticalListSortingStrategy}>
          <ol aria-label={t("order")}>{draft.parts.map((part, index) => <PartRow key={part.key} part={part} time={time.clock(starts[index]!)} onOpen={() => setEditing({ part, fresh: false })} />)}</ol>
        </SortableContext>
      </DndContext>
      {addButton}
    </div>
    </div>
    <ServiceTeamSection tenantId={tenantId} serviceId={service.id} title={draft.title} team={team} onBeforeChange={() => autosave.settle()}
      times={{ startsAt: new Date(Date.parse(draft.startsAt) - (draft.arriveMinutes ?? 0) * 60_000).toISOString(), endsAt: new Date(Math.max(new Date(ends).getTime(), Date.parse(draft.startsAt) + 15 * 60_000)).toISOString() }} />
    </div>

    <PhoneSheet open={Boolean(editing)} onOpenChange={(open) => { if (!open) { if (editing?.fresh) setEditing(null); else keep(); } }}>
      {editing && <PhoneSheetContent fit title={editing.fresh ? t("addPart") : t("editPart")} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-service-part-drawer="">
        <form className={cn("flex flex-col gap-2.5 pt-1 [&_[data-slot=label]]:gap-1.5", builderFields)} onSubmit={(event) => { event.preventDefault(); keep(); }}>
          <div role="radiogroup" aria-label={t("kind")} className="grid grid-cols-5 gap-1.5">
            {partKinds.map((kind) => <button key={kind} type="button" role="radio" aria-checked={editing.part.kind === kind} onClick={() => change({ kind })}
              className="flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-2xl text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-selected">
              <AppTile app={partLook[kind]} className="size-9" />{t(`kinds.${kind}`)}</button>)}
          </div>
          <Label className="flex flex-col items-stretch gap-2">{t("partTitle")}<Input value={editing.part.title} maxLength={120} onChange={(event) => change({ title: event.target.value })} /></Label>
          <div className="flex items-center justify-between gap-3">
            <span id="service-minutes" className="text-sm font-medium">{t("minutesLabel")}</span>
            <span className="flex items-center gap-2">
              <Button type="button" variant="secondary" data-round="" className="size-11 rounded-full" aria-label={t("fewer")} disabled={editing.part.minutes <= 0} onClick={() => change({ minutes: editing.part.minutes - 1 })}><Minus aria-hidden="true" /></Button>
              <Input type="number" inputMode="numeric" min={0} max={600} value={editing.part.minutes} aria-labelledby="service-minutes" className="w-20 text-center" onChange={(event) => change({ minutes: Math.min(600, Math.max(0, Math.round(Number(event.target.value) || 0))) })} />
              <Button type="button" variant="secondary" data-round="" className="size-11 rounded-full" aria-label={t("moreMinutes")} disabled={editing.part.minutes >= 600} onClick={() => change({ minutes: editing.part.minutes + 1 })}><Plus aria-hidden="true" /></Button>
            </span>
          </div>
          <Label className="flex flex-col items-stretch gap-2">{t("who")}<Input value={editing.part.who} maxLength={120} onChange={(event) => change({ who: event.target.value })} /></Label>
          {(roles.length > 0 || editing.part.kind === "song") && <div className="flex gap-3">
            {roles.length > 0 && <Label className="flex min-w-0 flex-1 flex-col items-stretch gap-2 [&>div]:w-full">{t("team")}<NativeSelect value={editing.part.roleId ?? ""} onChange={(event) => change({ roleId: event.target.value || null })}>
              <NativeSelectOption value="">{t("noTeam")}</NativeSelectOption>{roles.map((role) => <NativeSelectOption key={role.id} value={role.id}>{role.name}</NativeSelectOption>)}
            </NativeSelect></Label>}
            {editing.part.kind === "song" && <Label className={cn("flex flex-col items-stretch gap-2", roles.length > 0 ? "w-24" : "flex-1")}>{t("songKey")}<Input value={editing.part.songKey ?? ""} maxLength={8} onChange={(event) => change({ songKey: event.target.value })} /></Label>}
          </div>}
          <Label className="flex flex-col items-stretch gap-2">{t("note")}<Textarea rows={2} className="min-h-16 resize-none" value={editing.part.note} maxLength={2000} onChange={(event) => change({ note: event.target.value })} /></Label>
          <Label className="flex min-h-11 items-center justify-between gap-3">{t("teamCanSee")}<Switch checked={editing.part.noteShared} onCheckedChange={(noteShared) => change({ noteShared })} /></Label>
          {!editing.fresh && <div className="grid grid-cols-3 gap-2" data-service-part-actions="">
            <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full px-2" disabled={position <= 0} onClick={() => { move(position, position - 1); setEditing(null); }}><ArrowUp aria-hidden="true" />{t("moveUp")}</Button>
            <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full px-2" disabled={position === draft.parts.length - 1} onClick={() => { move(position, position + 1); setEditing(null); }}><ArrowDown aria-hidden="true" />{t("moveDown")}</Button>
            <Button type="button" variant="secondary" data-round="" className="min-h-11 rounded-full px-2 text-destructive" onClick={() => remove(editing.part)}><Trash2 aria-hidden="true" />{t("removePart")}</Button>
          </div>}
          {/* Only the main button stays in view; everything else scrolls above it. */}
          <div className="sticky bottom-0 -mb-2 bg-[var(--hv-sheet)] pt-1 pb-2">
            <Button type="submit" data-round="" className={builderMainButton} disabled={!editing.part.title.trim()}>{editing.fresh ? t("addToService") : t("done")}</Button>
          </div>
        </form>
      </PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={panel !== null} onOpenChange={(open) => { if (!open) setPanel(null); }}>
      {panel && <PhoneSheetContent fit title={panel === "details" ? t("details") : panel === "order" ? t("saveAsOrder") : t("title")} closeLabel={common("phoneBack")} className="overflow-y-auto">
        {panel === "menu" && <div className="flex flex-col">
          <button type="button" className={phoneSheetOption} onClick={() => setPanel("details")}><Settings2 aria-hidden="true" />{t("details")}</button>
          {draft.parts.length > 0 && <button type="button" className={phoneSheetOption} onClick={() => { setOrderName(draft.title); setPanel("order"); }}><Repeat aria-hidden="true" />{t("saveAsOrder")}</button>}
          <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => { setPanel(null); setConfirming(true); }}><Trash2 aria-hidden="true" />{t("delete")}</button>
        </div>}
        {panel === "details" && <form className={cn("flex flex-col gap-4 pt-1", builderFields)} onSubmit={(event) => { event.preventDefault(); setPanel(null); }}>
          <Label className="flex flex-col items-stretch gap-2">{t("name")}<Input value={draft.title} maxLength={120} onChange={(event) => set({ title: event.target.value })} /></Label>
          <Label className="flex flex-col items-stretch gap-2">{t("starts")}<Input type="datetime-local" defaultValue={toZonedInput(draft.startsAt, time.zone)} onChange={(event) => { const startsAt = fromZonedInput(event.target.value, time.zone); if (startsAt) set({ startsAt }); }} /></Label>
          <Label className="flex flex-col items-stretch gap-2">{t("arriveBefore")}<Input type="number" inputMode="numeric" min={0} max={600} value={draft.arriveMinutes ?? ""} onChange={(event) => set({ arriveMinutes: event.target.value === "" ? null : Math.min(600, Math.max(0, Math.round(Number(event.target.value)))) })} /></Label>
          <Button type="submit" data-round="" className={builderMainButton} disabled={!draft.title.trim()}>{t("done")}</Button>
        </form>}
        {panel === "order" && <form className={cn("flex flex-col gap-4 pt-1", builderFields)} onSubmit={(event) => { event.preventDefault(); if (orderName.trim()) void saveOrder(); }}>
          <Label className="flex flex-col items-stretch gap-2">{t("orderName")}<Input value={orderName} maxLength={120} onChange={(event) => setOrderName(event.target.value)} /></Label>
          <Button type="submit" data-round="" className={builderMainButton} disabled={!orderName.trim()}>{t("saveAsOrder")}</Button>
        </form>}
      </PhoneSheetContent>}
    </PhoneSheet>
    <ConfirmDialog open={confirming} onOpenChange={setConfirming} tone="destructive" title={t("deleteTitle")} description={t("deleteBody")} confirmLabel={t("delete")} cancelLabel={t("keep")} onConfirm={destroy} />
  </div>;
}
