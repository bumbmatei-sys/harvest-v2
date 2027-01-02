/** Harvest-owned: the phone builder every editor shares (page, course, article…). It knows nothing about what is built: rows, what can be added, sections and Publish come in as props. No kit code; composed from the shared phone drawer, header curve, joined header buttons, colour tiles and the installed shadcn parts (notes in docs/ui-sources.md). */
"use client";
import { SignInAgainArea } from "@/components/sign-in-again";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, closestCorners, DragOverlay, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronDown, ChevronRight, Ellipsis, Eye, EyeOff, GripVertical, Pencil, Plus, Search, Trash2, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneHeaderActions } from "@/components/phone-nav/header-actions";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import type { PhoneTone } from "@/lib/phone-apps";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useBackLayer } from "@/hooks/use-back-layer";
import { UpLink } from "@/components/shared/up-link";

/** The one round, full-width main button of the builder and its drawers. */
export const builderMainButton = "h-12 w-full shrink-0 rounded-full text-[15px] font-semibold";
/** Fields in a builder drawer are soft filled rows, not outlined boxes. */
export const builderFields = "[&_input:not([type=range]):not([type=search])]:h-12 [&_input:not([type=range]):not([type=search])]:rounded-[14px] [&_input:not([type=range]):not([type=search])]:border-0 [&_input:not([type=range]):not([type=search])]:bg-[var(--hv-field)] [&_select]:h-12 [&_select]:rounded-[14px] [&_select]:border-0 [&_select]:bg-[var(--hv-field)] [&_textarea]:rounded-[14px] [&_textarea]:border-0 [&_textarea]:bg-[var(--hv-field)]";

/** One choice of a few, as rows in one card with a check mark at the chosen one. */
export function BuilderChoices<T extends string>({ chips, id, label, value, onChange, options, disabled }: { id: string; label: string; value: T; onChange: (value: T) => void; options: { value: T; label: string; hint?: string }[]; disabled?: boolean; /** Each choice its own soft chip instead of rows in one card. */ chips?: boolean }) {
  return <RadioGroup value={value} onValueChange={(next) => onChange(next as T)} disabled={disabled} aria-label={label} className={cn("grid grid-cols-[minmax(0,1fr)]", chips ? "gap-2" : "gap-0 overflow-hidden rounded-[18px] bg-[var(--hv-field)] px-3")}>
    {options.map((option) => <Label key={option.value} htmlFor={`${id}-${option.value}`} className={cn("relative flex min-w-0 items-center gap-3 py-2 font-normal has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50", chips ? "min-h-12 rounded-full bg-[var(--hv-field)] px-4" : "min-h-14 border-b border-[var(--hv-row-line)] last:border-b-0")}>
      <RadioGroupItem id={`${id}-${option.value}`} value={option.value} className="peer sr-only" />
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{option.label}</span>{option.hint && <span className="block truncate text-xs text-muted-foreground">{option.hint}</span>}</span>
      <Check aria-hidden="true" className={cn("size-5 shrink-0 text-[var(--hv-blue)]", value !== option.value && "invisible")} />
    </Label>)}
  </RadioGroup>;
}

/** The builder's header band, also used by a full screen of one row (a lesson): Back, the title and its save state in the middle, Preview and ••• joined. */
export function BuilderHeader({ onRetry, title, savedNote, status, backHref, onBack, onPreview, menu }: { title: string; savedNote?: string; status?: ReactNode; backHref?: string; onBack?: () => void; /** Saving failed: offered beside the note. */ onRetry?: () => void; onPreview?: () => void; menu?: ReactNode }) {
  const t = useTranslations("Builder");
  const arrow = <ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" />;
  // Equal sides around the middle: the title is in the middle of the screen whenever it fits, with any buttons or none; only a long one moves or is cut.
  return <header className="phone-header-curve sticky top-0 z-20 -mx-4 -mt-4 grid grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-x-2.5 bg-background px-3.5 pt-3 pb-3">
    <div className="flex justify-start">
    {backHref ? <PhoneRoundButton asChild label={t("back")}><UpLink href={backHref}>{arrow}</UpLink></PhoneRoundButton> : <PhoneRoundButton label={t("back")} onClick={onBack}>{arrow}</PhoneRoundButton>}</div>
    <div className="min-w-0 text-center">
      {/* The list shell hides every h1 on a phone, so the title people see sits beside the one screen readers read. */}
      <h1 className="sr-only">{title}</h1>
      <div aria-hidden="true" data-builder-title="" className="truncate text-base leading-tight font-semibold">{title}</div>
      <p data-phone-keep="" className="flex flex-wrap items-center justify-center gap-x-1.5 text-center text-xs text-muted-foreground">{status}<span role="status" className="whitespace-nowrap">{savedNote}</span>{onRetry && <button type="button" onClick={onRetry} data-builder-retry="" className="relative font-semibold text-foreground underline underline-offset-2 after:absolute after:-inset-3.5">{t("retry")}</button>}</p>
    </div>
    <div className="flex justify-end">{(onPreview || menu) && <PhoneHeaderActions>
      {onPreview && <PhoneRoundButton label={t("preview")} onClick={onPreview} data-bio-preview-open=""><Eye aria-hidden="true" className="size-5" /></PhoneRoundButton>}
      {menu}
    </PhoneHeaderActions>}</div>
  </header>;
}

export type BuilderRow = { id: string; label: string; summary: string; hidden: boolean; problem: boolean; icon: LucideIcon; tone: PhoneTone; /** The group it stands in, where the rows are grouped. */ within?: string };
/** One named group of rows (a page's tab). It folds, is renamed in place and takes new rows. */
export type BuilderRowGroup = { id: string; title: string; hidden?: boolean; problem?: boolean; rename?: { value: string; maxLength: number; placeholder?: string; label: string; apply: (value: string) => void; /** The name field is open from the start (a group just added). */ start?: boolean };
  actions?: { key: string; label: string; icon: LucideIcon; disabled?: boolean; destructive?: boolean; run: () => void }[];
  /** Rows can be added and moved into it. */ open?: boolean };
/** `group` is the heading the tile sits under, already translated. `add` adds the thing and returns its row id. */
export type BuilderAddOption = { key: string; group: string; name: string; icon: LucideIcon; tone: PhoneTone; /** Why it cannot be added now. */ disabled?: string; /** The same in a word or two, shown on the grey tile. */ short?: string; add: (into?: string) => string;
  /** When set, tapping opens a drawer with this instead: pick one that exists or make one. `done` closes it and shows the new row. */ choose?: (done: (id: string) => void, into?: string) => ReactNode };
export type BuilderSection = { id: string; title: string; meta?: string; icon: LucideIcon; tone: PhoneTone; body: ReactNode; /** Holds work that closing would lose: the drawer asks. */ dirty?: boolean; /** The person was asked and chose to discard it. */ onDiscard?: () => void; /** Opened from somewhere else on the screen (the header), so it has no row in the list. */ unlisted?: boolean };
/** One thing that stops publishing, and where tapping it goes: a row's drawer, a section's drawer, the Add drawer, or (none) back to the page. */
export type BuilderProblem = { key: string; text: string; row?: string; section?: string; add?: boolean; /** Anywhere else: called once the drawer is closed. */ go?: () => void };

/** One row: its tile, name, a line of what is inside, a handle to drag and a menu that does the same without dragging. */
function Row({ row, onOpen, onMenu, selected, landing, carried }: { row: BuilderRow; onOpen: () => void; /** Absent: the row only opens, and ends in a chevron. */ onMenu?: () => void; /** Its screen is the one open. */ selected?: boolean; /** A row from another group would land before this one. */ landing?: boolean; /** Its copy travels with the finger; this one only keeps the place. */ carried?: boolean }) {
  const t = useTranslations("Builder");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-builder-block={row.id} data-hidden={row.hidden || undefined} aria-current={selected || undefined}
    className={cn("flex min-h-14 items-center gap-1 border-b border-[var(--hv-row-line)] bg-card last:border-b-0 motion-safe:transition-colors data-[new]:bg-selected aria-[current]:bg-selected", isDragging && (carried ? "opacity-40" : "relative z-10 shadow-lg"), landing && "shadow-[inset_0_2px_0_0_var(--ring)]")}>
    <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("drag", { label: row.label })}
      className="flex size-11 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
    <button type="button" onClick={onOpen} data-builder-open="" className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", row.hidden && "opacity-55")}>
      <AppTile app={{ icon: row.icon, tone: row.tone }} className="size-8" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{row.label}</span>
        <span className={cn("block truncate text-xs", row.problem ? "text-[color-mix(in_srgb,var(--hv-tile-gold)_55%,var(--foreground))]" : "text-muted-foreground")}>{row.problem ? t("needsAttention") : row.hidden ? t("hidden") : row.summary}</span>
      </span>
    </button>
    {onMenu ? <button type="button" aria-label={t("more", { label: row.label })} onClick={onMenu}
      className="flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Ellipsis aria-hidden="true" className="size-5" /></button>
      : <ChevronRight aria-hidden="true" className="me-3 size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}
  </li>;
}

/** A group's heading and its rows; an empty or folded group still takes a dragged row. */
function Group({ group, items, folded, target, onFold, onAdd, onMenu, children }: { group: BuilderRowGroup; items: BuilderRow[]; folded: boolean; /** A row from another group is over it. */ target: boolean; onFold: () => void; onAdd?: () => void; onMenu?: () => void; children: (items: BuilderRow[]) => ReactNode }) {
  const t = useTranslations("Builder");
  const { setNodeRef } = useDroppable({ id: `group:${group.id}`, disabled: !group.open });
  const [naming, setNaming] = useState(() => Boolean(group.rename?.start));
  const button = "flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
  return <section ref={setNodeRef} aria-label={group.title} data-builder-group={group.id} data-hidden={group.hidden || undefined} data-drop={target || undefined} className={cn("overflow-hidden rounded-2xl border bg-card shadow-soft", target && "ring-2 ring-ring")}>
    <div className={cn("flex min-h-14 items-center gap-1 pe-1", !folded && "border-b border-[var(--hv-row-line)]")}>
      {naming && group.rename ? <form className="flex min-w-0 flex-1 items-center gap-1 ps-3" onSubmit={(event) => { event.preventDefault(); setNaming(false); }}>
        <Input autoFocus className="min-h-11" aria-label={group.rename.label} maxLength={group.rename.maxLength} placeholder={group.rename.placeholder} value={group.rename.value} onChange={(event) => group.rename!.apply(event.target.value)} />
        {group.problem && <span className="shrink-0 text-xs text-[color-mix(in_srgb,var(--hv-tile-gold)_55%,var(--foreground))]">{t("needsAttention")}</span>}
        <Button type="submit" variant="ghost" size="icon" className="size-11" aria-label={t("renameDone")}><Check aria-hidden="true" /></Button>
      </form> : <button type="button" aria-expanded={!folded} onClick={onFold} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 px-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground motion-safe:transition-transform", folded && "-rotate-90 rtl:rotate-90")} />
        <span className="truncate text-sm font-semibold">{group.title}</span>
        <span aria-hidden="true" className="shrink-0 text-xs text-muted-foreground">{items.length}</span><span className="sr-only">{t("count", { count: items.length })}</span>
        {(group.hidden || group.problem) && <span className="shrink-0 text-xs text-muted-foreground">{group.problem ? t("needsAttention") : t("hidden")}</span>}
      </button>}
      {group.rename && !naming && <button type="button" className={button} aria-label={t("rename", { name: group.title })} onClick={() => setNaming(true)}><Pencil aria-hidden="true" className="size-4" /></button>}
      {onAdd && <button type="button" className={button} aria-label={t("addTo", { name: group.title })} onClick={onAdd} data-builder-group-add=""><Plus aria-hidden="true" className="size-5" /></button>}
      {onMenu && <button type="button" className={button} aria-label={t("more", { label: group.title })} onClick={onMenu}><Ellipsis aria-hidden="true" className="size-5" /></button>}
    </div>
    {!folded && (items.length ? <ol aria-label={group.title}>{children(items)}</ol> : <p className="px-4 py-3 text-sm text-muted-foreground">{t("emptyGroup")}</p>)}
  </section>;
}

/** The rows on their own, dragged or opened, for an editor's computer layout. */
export function BuilderRows({ label, items, selected, onOpen, onMove }: { label: string; items: BuilderRow[]; selected?: string; onOpen: (id: string) => void; onMove: (id: string, by: number) => void }) {
  const sensors = useRowSensors();
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
    if (over && active.id !== over.id) onMove(String(active.id), items.findIndex((row) => row.id === over.id) - items.findIndex((row) => row.id === active.id));
  }}>
    <SortableContext items={items.map((row) => row.id)} strategy={verticalListSortingStrategy}>
      <ol aria-label={label}>{items.map((row) => <Row key={row.id} row={row} selected={row.id === selected} onOpen={() => onOpen(row.id)} />)}</ol>
    </SortableContext>
  </DndContext>;
}
// An arrow key scrolls at once: with a gliding page, letting go before it has settled would leave the row where it was.
function useRowSensors() {
  return useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, scrollBehavior: "auto" }));
}

export type BuilderPhoneProps = {
  /** Something of the editor's own open over the builder (its preview): the device's Back closes it. */ overlay?: { open: boolean; close: () => void };
  title: string; status?: ReactNode; /** "Saved", "Saving…" or nothing. */ savedNote: string; onRetry?: () => void; backHref: string;
  /** The ••• button with its menu. */ menu: ReactNode; onPreview: () => void;
  /** What sits above the rows (the thing as it will look); `open` shows one of the sections' drawers. */ header: (open: (id: string) => void) => ReactNode; alerts: ReactNode; /** Said inside an open drawer too: the page under it is covered. */ drawerNotice?: ReactNode;
  rows: { title: string; items: BuilderRow[]; /** The fields of one row, for its drawer. */ fields: (id: string) => ReactNode; /** Set when a row opens the editor's own full screen instead of the drawer. */ onOpen?: (id: string) => void; /** A row whose drawer opens by itself (coming back to it). */ reopen?: string | null; onClosed: (id: string) => void;
    onMove: (id: string, by: number) => void; /** Rows stand under these, in this order. */ groups?: BuilderRowGroup[]; /** Into another group, before the named row or at its end. */ onPlace?: (id: string, group: string, before: string | null) => void;
    addGroup?: { label: string; disabled?: boolean; run: () => void };
    /** Absent: the rows cannot be hidden. */ onToggle?: (id: string) => void; /** Removes the row and returns what puts it back. */ onRemove: (id: string) => () => void };
  add: { label: string; searchLabel: string; options: BuilderAddOption[]; /** Faint rows for what is usually here and is not yet. */ suggested: BuilderAddOption[]; /** Nothing more fits, said in this line. */ full?: string; /** Add is the last row inside the rows card ("Add lesson") instead of a button under it. */ inline?: boolean; /** A second button beside Add ("Add section"). */ secondary?: { label: string; onClick: () => void } };
  sections: BuilderSection[];
  /** Someone who only reads: no rows of their own to show, nothing to add and nothing to publish. */ readOnly?: boolean;
  /** A section's drawer that is open from the start (an address that names it). */ openSection?: string;
  /** Inside an editor's computer layout, which has its own header and Publish button: the rows, sections and drawers only. */ panel?: boolean;
  publish: { label: string; disabled: boolean; title: string; open: boolean; onOpenChange: (open: boolean) => void; problems: BuilderProblem[]; /** Set once it is live: shown instead of the checks and the button. */ done?: { title: string; body: ReactNode }; /** Fields that are part of publishing (the address). */ body: ReactNode; onConfirm: () => void };
};

/** Every drawer here is the shared sheet or dialog, so Back closes it before it leaves (hooks/use-back-layer). The overlay is not, and joins itself. */
export function BuilderPhone(props: BuilderPhoneProps) {
  return <>{props.overlay && <Overlay {...props.overlay} />}<Screen {...props} /></>;
}
function Overlay({ open, close }: { open: boolean; close: () => void }) {
  useBackLayer({ open, onOpenChange: (next) => { if (!next) close(); } });
  return null;
}

function Screen({ onRetry, title, status, savedNote, backHref, menu, onPreview, header, alerts, drawerNotice, rows, add, sections, publish, readOnly = false, panel: inPanel = false, openSection }: BuilderPhoneProps) {
  const t = useTranslations("Builder"), app = useTranslations("ComponentsAppShell");
  const [editing, setEditing] = useState<string | null>(null), [menuFor, setMenuFor] = useState<string | null>(null), [adding, setAdding] = useState(false), [into, setInto] = useState<string | undefined>(undefined);
  const [section, setSection] = useState<string | null>(() => openSection ?? null), [query, setQuery] = useState(""), [choosing, setChoosing] = useState<string | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set()), [groupMenu, setGroupMenu] = useState<string | null>(null);
  // The row in hand and what it is over, while one is dragged between groups.
  const [held, setHeld] = useState<{ id: string; over: string | null } | null>(null);
  useEffect(() => {
    if (!rows.reopen) return;
    const wait = setTimeout(() => setEditing(rows.reopen!), 0);
    return () => clearTimeout(wait);
  }, [rows.reopen]);
  const sensors = useRowSensors();
  const items = rows.items, current = items.find((row) => row.id === editing), chosen = items.find((row) => row.id === menuFor), panel = sections.find((item) => item.id === section);
  // Up and down stay within the row's own group.
  const beside = (id: string | null) => { const row = items.find((item) => item.id === id); return row ? items.filter((item) => item.within === row.within) : []; };
  const position = beside(menuFor).findIndex((row) => row.id === menuFor), last = beside(menuFor).length - 1;
  const menuGroup = rows.groups?.find((group) => group.id === groupMenu);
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
  /** Into another group; the undo puts it back before the row that followed it. */
  function place(id: string, group: string, before: string | null) {
    const row = items.find((item) => item.id === id);
    if (row?.within === undefined || !rows.onPlace) return;
    const was = row.within, siblings = beside(id), next = siblings[siblings.findIndex((item) => item.id === id) + 1]?.id ?? null;
    rows.onPlace(id, group, before);
    setFolded((set) => new Set([...set].filter((item) => item !== group)));
    undoable(t("movedTo", { name: rows.groups?.find((item) => item.id === group)?.title ?? "" }), () => rows.onPlace!(id, was, next));
  }
  const carried = held ? items.find((item) => item.id === held.id) : undefined;
  const overRow = held?.over ? items.find((item) => item.id === held.over) : undefined;
  const overGroup = held?.over?.startsWith("group:") ? held.over.slice(6) : overRow?.within;
  // Another group that takes rows: it is marked, and so is the row this one would stand before.
  const dropGroup = carried && overGroup !== carried.within && rows.groups?.find((group) => group.id === overGroup)?.open ? overGroup : undefined;
  // What a screen reader hears says names, never the ids behind them.
  const nameOf = (id: string | number) => String(id).startsWith("group:") ? rows.groups?.find((group) => group.id === String(id).slice(6))?.title ?? "" : items.find((item) => item.id === id)?.label ?? "";
  const announcements = {
    onDragStart: ({ active }: { active: { id: string | number } }) => t("picked", { name: nameOf(active.id) }),
    onDragOver: ({ active, over }: { active: { id: string | number }; over: { id: string | number } | null }) => over ? t("overTarget", { name: nameOf(active.id), target: nameOf(over.id) }) : "",
    onDragEnd: ({ active }: { active: { id: string | number } }) => t("dropped", { name: nameOf(active.id) }),
    onDragCancel: ({ active }: { active: { id: string | number } }) => t("dragCancelled", { name: nameOf(active.id) }),
  };
  function dragEnd({ active, over }: DragEndEvent) {
    setHeld(null);
    if (!over || active.id === over.id) return;
    const id = String(active.id), row = items.find((item) => item.id === id), target = String(over.id);
    const onGroup = target.startsWith("group:") ? target.slice(6) : null;
    const other = onGroup === null ? items.find((item) => item.id === target) : undefined;
    const group = onGroup ?? other?.within;
    if (rows.groups && group !== row?.within) { if (group !== undefined && rows.groups.find((item) => item.id === group)?.open) place(id, group, other?.id ?? null); return; }
    const siblings = beside(id), by = siblings.findIndex((item) => item.id === target) - siblings.findIndex((item) => item.id === id);
    if (siblings.some((item) => item.id === target)) move(id, by);
  }
  const chooser = add.options.find((option) => option.key === choosing);
  // A drawer opened without a Radix trigger gives focus back to the control that was pressed.
  const opener = useRef<HTMLElement | null>(null);
  const remember = () => { opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null; };
  const refocus = (event: Event) => { const target = opener.current; if (target?.isConnected) { event.preventDefault(); target.focus(); } };
  function addOne(option: BuilderAddOption) {
    setAdding(false); setQuery("");
    if (into) setFolded((set) => new Set([...set].filter((item) => item !== into)));
    if (option.choose) { setChoosing(option.key); return; }
    setEditing(option.add(into));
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
    else if (problem.add) { setInto(undefined); setAdding(true); }
    else if (problem.go) setTimeout(problem.go, 350);
    else window.scrollTo({ top: 0 });
  }
  const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";

  return <div className={cn("flex min-w-0 flex-col gap-4", !readOnly && !inPanel && "pb-28")} {...(inPanel ? { "data-builder-panel-screen": "" } : { "data-builder-screen": "", "data-tablet-screen": "editor" })}>
    {!inPanel && <BuilderHeader onRetry={onRetry} title={title} status={status} savedNote={savedNote} backHref={backHref} onPreview={onPreview} menu={menu} />}
    <SignInAgainArea>{alerts}</SignInAgainArea>
    <div className="contents" onClickCapture={remember}>{header(setSection)}</div>

    {!readOnly && <section aria-labelledby="builder-rows" className="flex flex-col gap-2">
      <h2 id="builder-rows" className="px-1 text-xs font-medium text-muted-foreground">{rows.title}</h2>
      {rows.groups && <DndContext sensors={sensors} collisionDetection={closestCorners} accessibility={{ announcements }} onDragStart={({ active }) => setHeld({ id: String(active.id), over: null })}
        onDragOver={({ active, over }) => setHeld({ id: String(active.id), over: over ? String(over.id) : null })} onDragCancel={() => setHeld(null)} onDragEnd={dragEnd}>
        {rows.groups.map((group) => { const own = items.filter((row) => row.within === group.id);
          return <Group key={group.id} group={group} items={own} folded={folded.has(group.id)} target={dropGroup === group.id} onFold={() => setFolded((set) => { const next = new Set(set); if (!next.delete(group.id)) next.add(group.id); return next; })}
            onAdd={group.open && !add.full ? () => { remember(); setInto(group.id); setAdding(true); } : undefined} onMenu={group.actions ? () => { remember(); setGroupMenu(group.id); } : undefined}>
            {(list) => <SortableContext items={list.map((row) => row.id)} strategy={verticalListSortingStrategy}>
              {list.map((row) => <Row key={row.id} row={row} carried landing={dropGroup !== undefined && overRow?.id === row.id} onOpen={() => setEditing(row.id)} onMenu={() => setMenuFor(row.id)} />)}</SortableContext>}
          </Group>; })}
        {rows.addGroup && <Button type="button" variant="ghost" className="min-h-11 rounded-full text-muted-foreground" disabled={rows.addGroup.disabled} onClick={rows.addGroup.run} data-builder-add-group="" data-round=""><Plus aria-hidden="true" />{rows.addGroup.label}</Button>}
        {/* The row in hand, over everything: no group cuts it off and it never jumps back while held. */}
        <DragOverlay dropAnimation={null}>{carried && <div className="flex min-h-14 items-center gap-3 rounded-xl border bg-card px-4 shadow-lg" data-builder-carried="">
          <AppTile app={{ icon: carried.icon, tone: carried.tone }} className="size-8" /><span className="min-w-0 truncate text-sm font-medium">{carried.label}</span></div>}</DragOverlay>
      </DndContext>}
      {!rows.groups && (items.length > 0 || add.inline) && <div className={card}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
          <SortableContext items={items.map((row) => row.id)} strategy={verticalListSortingStrategy}>
            <ol aria-label={rows.title}>{items.map((row) => <Row key={row.id} row={row} onOpen={() => rows.onOpen ? rows.onOpen(row.id) : setEditing(row.id)} onMenu={rows.onOpen ? undefined : () => setMenuFor(row.id)} />)}</ol>
          </SortableContext>
        </DndContext>
        {add.inline && <button type="button" disabled={Boolean(add.full)} onClick={() => { setInto(undefined); setAdding(true); }} data-builder-add="" className="flex min-h-13 w-full items-center gap-3 border-t border-[var(--hv-row-line)] px-4 text-start text-sm font-semibold text-[var(--hv-blue)] dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))] outline-none first:border-t-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-45"><Plus aria-hidden="true" className="size-5" />{add.label}</button>}
      </div>}
      {add.suggested.length > 0 && <ul className={card} data-builder-suggested="">
        {add.suggested.map((option) => <li key={option.key} className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] ps-3 pe-2 last:border-b-0">
          <AppTile app={{ icon: option.icon, tone: option.tone }} className="size-8 opacity-50" />
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{option.name}</span>
          <Button type="button" variant="ghost" className="min-h-11" aria-label={t("addNamed", { name: option.name })} onClick={() => { setInto(undefined); setAdding(false); if (option.choose) setChoosing(option.key); else setEditing(option.add()); }}><Plus aria-hidden="true" />{t("add")}</Button>
        </li>)}
      </ul>}
      {!add.inline && <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={Boolean(add.full)} onClick={() => { setInto(undefined); setAdding(true); }} data-builder-add="" data-round=""><Plus aria-hidden="true" />{add.label}</Button>}
      {add.secondary && <Button type="button" variant="ghost" className="min-h-11 rounded-full text-muted-foreground" onClick={add.secondary.onClick} data-builder-add-secondary="" data-round=""><Plus aria-hidden="true" />{add.secondary.label}</Button>}
      {add.full && <p className="px-1 text-xs text-muted-foreground">{add.full}</p>}
    </section>}

    <ul className={card}>{sections.filter((item) => !item.unlisted).map((item) => <li key={item.id} className="border-b border-[var(--hv-row-line)] last:border-b-0">
      <button type="button" onClick={() => { remember(); setSection(item.id); }} data-builder-section={item.id} className="flex min-h-14 w-full items-center gap-3 px-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <AppTile app={{ icon: item.icon, tone: item.tone }} className="size-8" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title}</span>
        {item.meta && <span className="max-w-32 truncate text-xs text-muted-foreground">{item.meta}</span>}
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
      </button>
    </li>)}</ul>

    {/* No bar behind it: the page fades out under the button. */}
    {!readOnly && !inPanel && <div className="fixed inset-x-0 bottom-0 z-20 bg-[linear-gradient(transparent,var(--background)_34%)] px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
      <Button type="button" className={cn(builderMainButton, "h-[50px]")} disabled={publish.disabled} onClick={() => { remember(); publish.onOpenChange(true); }} data-builder-publish="" data-round="">{publish.label}</Button>
    </div>}

    <PhoneSheet open={Boolean(current)} onOpenChange={(open) => { if (!open) close(); }}>
      {current && <PhoneSheetContent fit title={current.label} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-drawer="">
        <div className={cn("flex shrink-0 flex-col gap-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]", builderFields)}><SignInAgainArea>{drawerNotice}</SignInAgainArea>{rows.fields(current.id)}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(chosen)} onOpenChange={(open) => { if (!open) setMenuFor(null); }}>
      {chosen && <PhoneSheetContent fit title={chosen.label} closeLabel={app("phoneBack")}>
        <div className="flex flex-col">
          {rows.onToggle && <button type="button" className={phoneSheetOption} onClick={() => { toggle(chosen); setMenuFor(null); }}>{chosen.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}{t(chosen.hidden ? "show" : "hide")}</button>}
          <button type="button" className={cn(phoneSheetOption, "disabled:opacity-40")} disabled={position === 0} onClick={() => { move(chosen.id, -1); setMenuFor(null); }}><ArrowUp aria-hidden="true" />{t("moveUp")}</button>
          <button type="button" className={cn(phoneSheetOption, "disabled:opacity-40")} disabled={position === last} onClick={() => { move(chosen.id, 1); setMenuFor(null); }}><ArrowDown aria-hidden="true" />{t("moveDown")}</button>
          {rows.groups?.filter((group) => group.open && group.id !== chosen.within).map((group) => <button key={group.id} type="button" className={phoneSheetOption} onClick={() => { setMenuFor(null); place(chosen.id, group.id, null); }}>
            <ArrowRight aria-hidden="true" className="rtl:rotate-180" />{t("moveTo", { name: group.title })}</button>)}
          <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => { setMenuFor(null); undoable(t("removed"), rows.onRemove(chosen.id)); }}><Trash2 aria-hidden="true" />{t("remove")}</button>
        </div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(menuGroup)} onOpenChange={(open) => { if (!open) setGroupMenu(null); }}>
      {menuGroup?.actions && <PhoneSheetContent fit title={menuGroup.title} closeLabel={app("phoneBack")} onCloseAutoFocus={refocus}>
        <div className="flex flex-col">{menuGroup.actions.map((action) => <button key={action.key} type="button" disabled={action.disabled} className={cn(phoneSheetOption, "disabled:opacity-40", action.destructive && "text-destructive")}
          onClick={() => { setGroupMenu(null); action.run(); }}><action.icon aria-hidden="true" />{action.label}</button>)}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={adding} onOpenChange={setAdding}>
      <PhoneSheetContent fit={add.options.length <= 8} title={add.label} closeLabel={app("phoneBack")} className={cn("overflow-y-auto", add.options.length > 8 && "h-[80dvh]")} data-builder-add-drawer="">
        {/* A search box only where there is something to search through. */}
        {add.options.length > 8 && <div className="relative mb-3">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={add.searchLabel} placeholder={add.searchLabel} className="min-h-11 rounded-[13px] ps-10" />
        </div>}
        {groups.map((group) => <section key={group} className="mb-3">
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">{group}</h3>
          {/* Three to a row, all the same size: only as high as the icon and the name. */}
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">{found.filter((option) => option.group === group).map((option) => <li key={option.key}>
            <button type="button" disabled={Boolean(option.disabled)} onClick={() => addOne(option)} data-builder-tile={option.key}
              className="relative flex h-full w-full flex-col items-center justify-start gap-1.5 rounded-[18px] bg-[var(--hv-field)] px-2 py-3 text-center text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45">
              <AppTile app={{ icon: option.icon, tone: option.tone }} className="size-8" />{option.name.replace(/-/g, "\u2011")}
              {/* A grey tile says why in a word or two where the screen gives them; the full reason is read aloud. */}
              {option.disabled && (option.short ? <><span aria-hidden="true" className="text-xs leading-tight font-normal">{option.short}</span><span className="sr-only">{option.disabled}</span></> : <span className="sr-only">{option.disabled}</span>)}
            </button>
          </li>)}</ul>
        </section>)}
        {found.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{t("noMatch")}</p>}
      </PhoneSheetContent>
    </PhoneSheet>

    <PhoneSheet open={Boolean(chooser)} onOpenChange={(open) => { if (!open) setChoosing(null); }}>
      {chooser?.choose && <PhoneSheetContent fit title={chooser.name} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-choose={chooser.key}><div className={builderFields}>{chooser.choose(chosenRow, into)}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(panel)} onOpenChange={(open) => { if (open) return; if (panel?.dirty) panel.onDiscard?.(); setSection(null); }}>
      {panel && <PhoneSheetContent fit title={panel.title} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-panel={panel.id} onCloseAutoFocus={refocus} dirty={panel.dirty || undefined}>
        <div className={cn("flex flex-col gap-4", builderFields)}><SignInAgainArea>{drawerNotice}</SignInAgainArea>{panel.body}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={publish.open} onOpenChange={publish.onOpenChange}>
      <PhoneSheetContent fit title={publish.done?.title ?? publish.title} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-publish-drawer="" onCloseAutoFocus={refocus}>
        <div className={cn("flex flex-col gap-4", builderFields)}>
          {publish.done ? publish.done.body : <>
          {publish.body}
          {/* Only what still stops it; each line goes to the place that fixes it. */}
          {publish.problems.length > 0 ? <ul className="overflow-hidden rounded-xl border" data-builder-problems="">{publish.problems.map((problem) => <li key={problem.key} className="border-b border-[var(--hv-row-line)] last:border-b-0">
            <button type="button" onClick={() => go(problem)} className="flex min-h-12 w-full items-center gap-3 px-3 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
              <span className="min-w-0 flex-1">{problem.text}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></button>
          </li>)}</ul> : <p className="flex items-center gap-2 text-sm" data-builder-ready=""><Check aria-hidden="true" className="size-4" />{t("ready")}</p>}
          <Button type="button" className={builderMainButton} disabled={publish.disabled || publish.problems.length > 0} onClick={publish.onConfirm} data-builder-confirm="">{publish.label}</Button>
          </>}
        </div></PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
