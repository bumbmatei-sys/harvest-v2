/** Harvest-owned: the phone builder every editor shares (page, course, article…). It knows nothing about what is built: rows, what can be added, sections and Publish come in as props. No kit code; composed from the shared phone drawer, header curve, joined header buttons, colour tiles and the installed shadcn parts (notes in docs/ui-sources.md). */
"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronRight, Ellipsis, Eye, EyeOff, GripVertical, Plus, Search, Trash2, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneHeaderActions } from "@/components/phone-nav/header-actions";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PhoneTone } from "@/lib/phone-apps";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type BuilderRow = { id: string; label: string; summary: string; hidden: boolean; problem: boolean; icon: LucideIcon; tone: PhoneTone };
/** `group` is the heading the tile sits under, already translated. `add` adds the thing and returns its row id. */
export type BuilderAddOption = { key: string; group: string; name: string; icon: LucideIcon; tone: PhoneTone; /** Why it cannot be added now. */ disabled?: string; add: () => string;
  /** When set, tapping opens a drawer with this instead: pick one that exists or make one. `done` closes it and shows the new row. */ choose?: (done: (id: string) => void) => ReactNode };
export type BuilderSection = { id: string; title: string; meta?: string; icon: LucideIcon; tone: PhoneTone; body: ReactNode };
/** One thing that stops publishing, and where tapping it goes: a row's drawer, a section's drawer, the Add drawer, or (none) back to the page. */
export type BuilderProblem = { key: string; text: string; row?: string; section?: string; add?: boolean };

/** One row: its tile, name, a line of what is inside, a handle to drag and a menu that does the same without dragging. */
function Row({ row, onOpen, onMenu }: { row: BuilderRow; onOpen: () => void; onMenu: () => void }) {
  const t = useTranslations("Builder");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-builder-block={row.id} data-hidden={row.hidden || undefined}
    className={cn("flex min-h-14 items-center gap-1 border-b border-[var(--hv-row-line)] bg-card last:border-b-0 motion-safe:transition-colors data-[new]:bg-selected", isDragging && "relative z-10 shadow-lg")}>
    <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("drag", { label: row.label })}
      className="flex size-11 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
    <button type="button" onClick={onOpen} data-builder-open="" className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", row.hidden && "opacity-55")}>
      <AppTile app={{ icon: row.icon, tone: row.tone }} className="size-8" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{row.label}</span>
        <span className={cn("block truncate text-xs", row.problem ? "text-[color-mix(in_srgb,var(--hv-tile-gold)_55%,var(--foreground))]" : "text-muted-foreground")}>{row.problem ? t("needsAttention") : row.hidden ? t("hidden") : row.summary}</span>
      </span>
    </button>
    <button type="button" aria-label={t("more", { label: row.label })} onClick={onMenu}
      className="flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Ellipsis aria-hidden="true" className="size-5" /></button>
  </li>;
}

export function BuilderPhone({ title, status, savedNote, backHref, menu, onPreview, header, alerts, rows, add, sections, publish }: {
  title: string; status: ReactNode; /** "Saved", "Saving…" or nothing. */ savedNote: string; backHref: string;
  /** The ••• button with its menu. */ menu: ReactNode; onPreview: () => void;
  /** What sits above the rows (the thing as it will look); `open` shows one of the sections' drawers. */ header: (open: (id: string) => void) => ReactNode; alerts: ReactNode;
  rows: { title: string; items: BuilderRow[]; /** The fields of one row, for its drawer. */ fields: (id: string) => ReactNode; onClosed: (id: string) => void;
    onMove: (id: string, by: number) => void; /** Absent: the rows cannot be hidden. */ onToggle?: (id: string) => void; /** Removes the row and returns what puts it back. */ onRemove: (id: string) => () => void };
  add: { label: string; searchLabel: string; options: BuilderAddOption[]; /** Faint rows for what is usually here and is not yet. */ suggested: BuilderAddOption[]; /** Nothing more fits, said in this line. */ full?: string; /** A second button beside Add ("Add section"). */ secondary?: { label: string; onClick: () => void } };
  sections: BuilderSection[];
  publish: { label: string; disabled: boolean; title: string; open: boolean; onOpenChange: (open: boolean) => void; problems: BuilderProblem[]; /** Fields that are part of publishing (the address). */ body: ReactNode; onConfirm: () => void };
}) {
  const t = useTranslations("Builder"), app = useTranslations("ComponentsAppShell");
  const [editing, setEditing] = useState<string | null>(null), [menuFor, setMenuFor] = useState<string | null>(null), [adding, setAdding] = useState(false);
  const [section, setSection] = useState<string | null>(null), [query, setQuery] = useState(""), [choosing, setChoosing] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const items = rows.items, current = items.find((row) => row.id === editing), chosen = items.find((row) => row.id === menuFor), panel = sections.find((item) => item.id === section);
  const position = items.findIndex((row) => row.id === menuFor);
  const needle = query.trim().toLowerCase(), found = add.options.filter((option) => !needle || option.name.toLowerCase().includes(needle));
  const groups = [...new Set(found.map((option) => option.group))];
  const undoable = (text: string, undo: () => void) => notify.success(text, { action: { label: t("undo"), onClick: undo } });
  function move(id: string, by: number) {
    rows.onMove(id, by);
    undoable(t("moved"), () => rows.onMove(id, -by));
  }
  function toggle(row: BuilderRow) {
    const flip = rows.onToggle!;
    flip(row.id);
    undoable(t(row.hidden ? "shownDone" : "hiddenDone"), () => flip(row.id));
  }
  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    move(String(active.id), items.findIndex((row) => row.id === over.id) - items.findIndex((row) => row.id === active.id));
  }
  const chooser = add.options.find((option) => option.key === choosing);
  function addOne(option: BuilderAddOption) {
    setAdding(false); setQuery("");
    if (option.choose) { setChoosing(option.key); return; }
    setEditing(option.add());
  }
  /** A row that was picked or made in its own drawer is shown, not opened. */
  function chosenRow(id: string) {
    setChoosing(null);
    highlight(id);
  }
  function highlight(id: string) {
    setTimeout(() => {
      const row = document.querySelector<HTMLElement>(`[data-builder-block="${id}"]`);
      if (!row) return;
      row.scrollIntoView({ block: "nearest" });
      row.setAttribute("data-new", "");
      setTimeout(() => row.removeAttribute("data-new"), 1500);
    }, 100);
  }
  /** After its drawer closes a row is scrolled to and shown for a moment. */
  function close() {
    const id = editing;
    setEditing(null);
    if (id) rows.onClosed(id);
    if (id) highlight(id);
  }
  function go(problem: BuilderProblem) {
    publish.onOpenChange(false);
    if (problem.row) setEditing(problem.row);
    else if (problem.section) setSection(problem.section);
    else if (problem.add) setAdding(true);
    else window.scrollTo({ top: 0 });
  }
  const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";

  return <div className="flex min-w-0 flex-col gap-4 pb-28" data-builder-screen="">
    {/* The same header as every phone screen: one band with the curve, joined round buttons. */}
    <header className="phone-header-curve sticky top-0 z-20 -mx-4 -mt-4 flex items-center gap-2.5 bg-background px-3.5 pt-3 pb-3">
      <PhoneRoundButton asChild label={t("back")}><Link href={backHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Link></PhoneRoundButton>
      <div className="min-w-0 flex-1">
        {/* The list shell hides every h1 on a phone, so the title people see sits beside the one screen readers read. */}
        <h1 className="sr-only">{title}</h1>
        <div aria-hidden="true" data-builder-title="" className="truncate text-lg leading-tight font-semibold">{title}</div>
        <p data-phone-keep="" className="flex items-center gap-2 truncate text-xs text-muted-foreground">{status}<span role="status" className="truncate">{savedNote}</span></p>
      </div>
      <PhoneHeaderActions>
        <PhoneRoundButton label={t("preview")} onClick={onPreview} data-bio-preview-open=""><Eye aria-hidden="true" className="size-5" /></PhoneRoundButton>
        {menu}
      </PhoneHeaderActions>
    </header>
    {alerts}
    {header(setSection)}

    <section aria-labelledby="builder-rows" className="flex flex-col gap-2">
      <h2 id="builder-rows" className="px-1 text-xs font-medium text-muted-foreground">{rows.title}</h2>
      {items.length > 0 && <div className={card}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
          <SortableContext items={items.map((row) => row.id)} strategy={verticalListSortingStrategy}>
            <ol aria-label={rows.title}>{items.map((row) => <Row key={row.id} row={row} onOpen={() => setEditing(row.id)} onMenu={() => setMenuFor(row.id)} />)}</ol>
          </SortableContext>
        </DndContext>
      </div>}
      {add.suggested.length > 0 && <ul className="overflow-hidden rounded-2xl border border-dashed" data-builder-suggested="">
        {add.suggested.map((option) => <li key={option.key} className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] ps-3 pe-2 last:border-b-0">
          <AppTile app={{ icon: option.icon, tone: option.tone }} className="size-8 opacity-50" />
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{option.name}</span>
          <Button type="button" variant="ghost" className="min-h-11" aria-label={t("addNamed", { name: option.name })} onClick={() => addOne(option)}><Plus aria-hidden="true" />{t("add")}</Button>
        </li>)}
      </ul>}
      <Button type="button" variant="outline" className="min-h-11 rounded-xl" disabled={Boolean(add.full)} onClick={() => setAdding(true)} data-builder-add=""><Plus aria-hidden="true" />{add.label}</Button>
      {add.secondary && <Button type="button" variant="outline" className="min-h-11 rounded-xl" onClick={add.secondary.onClick} data-builder-add-secondary=""><Plus aria-hidden="true" />{add.secondary.label}</Button>}
      {add.full && <p className="px-1 text-xs text-muted-foreground">{add.full}</p>}
    </section>

    <ul className={card}>{sections.map((item) => <li key={item.id} className="border-b border-[var(--hv-row-line)] last:border-b-0">
      <button type="button" onClick={() => setSection(item.id)} data-builder-section={item.id} className="flex min-h-14 w-full items-center gap-3 px-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <AppTile app={{ icon: item.icon, tone: item.tone }} className="size-8" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
        {item.meta && <span className="max-w-32 truncate text-xs text-muted-foreground">{item.meta}</span>}
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
      </button>
    </li>)}</ul>

    <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
      <Button type="button" className="min-h-11 w-full" disabled={publish.disabled} onClick={() => publish.onOpenChange(true)} data-builder-publish="">{publish.label}</Button>
    </div>

    <PhoneSheet open={Boolean(current)} onOpenChange={(open) => { if (!open) close(); }}>
      {current && <PhoneSheetContent title={current.label} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-drawer="">
        <div className="flex flex-col gap-4">{rows.fields(current.id)}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(chosen)} onOpenChange={(open) => { if (!open) setMenuFor(null); }}>
      {chosen && <PhoneSheetContent fit title={chosen.label} closeLabel={app("phoneBack")}>
        <div className="flex flex-col">
          {rows.onToggle && <button type="button" className={phoneSheetOption} onClick={() => { toggle(chosen); setMenuFor(null); }}>{chosen.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}{t(chosen.hidden ? "show" : "hide")}</button>}
          <button type="button" className={cn(phoneSheetOption, "disabled:opacity-40")} disabled={position === 0} onClick={() => { move(chosen.id, -1); setMenuFor(null); }}><ArrowUp aria-hidden="true" />{t("moveUp")}</button>
          <button type="button" className={cn(phoneSheetOption, "disabled:opacity-40")} disabled={position === items.length - 1} onClick={() => { move(chosen.id, 1); setMenuFor(null); }}><ArrowDown aria-hidden="true" />{t("moveDown")}</button>
          <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => { setMenuFor(null); undoable(t("removed"), rows.onRemove(chosen.id)); }}><Trash2 aria-hidden="true" />{t("remove")}</button>
        </div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={adding} onOpenChange={setAdding}>
      <PhoneSheetContent title={add.label} closeLabel={app("phoneBack")} className="h-[80dvh] overflow-y-auto" data-builder-add-drawer="">
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={add.searchLabel} placeholder={add.searchLabel} className="min-h-11 rounded-[13px] ps-10" />
        </div>
        {groups.map((group) => <section key={group} className="mb-3">
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">{group}</h3>
          <ul className="grid grid-cols-3 gap-2">{found.filter((option) => option.group === group).map((option) => <li key={option.key}>
            <button type="button" disabled={Boolean(option.disabled)} onClick={() => addOne(option)} data-builder-tile={option.key}
              className="flex h-full min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-xl border bg-card p-2 text-center text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45">
              <AppTile app={{ icon: option.icon, tone: option.tone }} className="size-8" />{option.name}
              {option.disabled && <span className="text-[12px] font-normal text-muted-foreground">{option.disabled}</span>}
            </button>
          </li>)}</ul>
        </section>)}
        {found.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{t("noMatch")}</p>}
      </PhoneSheetContent>
    </PhoneSheet>

    <PhoneSheet open={Boolean(chooser)} onOpenChange={(open) => { if (!open) setChoosing(null); }}>
      {chooser?.choose && <PhoneSheetContent title={chooser.name} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-choose={chooser.key}>{chooser.choose(chosenRow)}</PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(panel)} onOpenChange={(open) => { if (!open) setSection(null); }}>
      {panel && <PhoneSheetContent title={panel.title} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-panel={panel.id}>
        <div className="flex flex-col gap-4">{panel.body}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={publish.open} onOpenChange={publish.onOpenChange}>
      <PhoneSheetContent title={publish.title} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-publish-drawer="">
        <div className="flex flex-col gap-4">
          {publish.body}
          {/* Only what still stops it; each line goes to the place that fixes it. */}
          {publish.problems.length > 0 ? <ul className="overflow-hidden rounded-xl border" data-builder-problems="">{publish.problems.map((problem) => <li key={problem.key} className="border-b border-[var(--hv-row-line)] last:border-b-0">
            <button type="button" onClick={() => go(problem)} className="flex min-h-12 w-full items-center gap-3 px-3 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
              <span className="min-w-0 flex-1">{problem.text}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></button>
          </li>)}</ul> : <p className="flex items-center gap-2 text-sm" data-builder-ready=""><Check aria-hidden="true" className="size-4" />{t("ready")}</p>}
          <Button type="button" className="min-h-11" disabled={publish.disabled || publish.problems.length > 0} onClick={publish.onConfirm} data-builder-confirm="">{publish.label}</Button>
        </div></PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
