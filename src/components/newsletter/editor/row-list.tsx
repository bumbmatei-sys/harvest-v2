/** Harvest-owned: the rows of a list block as drawn (docs/design/reference/newsletter/editor, row and list): each row on one line, dragged by its grip,
 *  opened for its settings; then "Add row", and for dated lists "Add from my events". */
"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Calendar, ChevronLeft, ChevronRight, GripVertical, Plus, Trash2 } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { emailColors } from "@/lib/email/email-theme-registry";
import { eventRow, LoadFailed, useComingEvents } from "@/components/newsletter/editor/add-drawer";

/** A row and a key of its own, so it keeps its place while it is dragged. */
type Keyed = { key: string };

export function validMoveIndices(length: number, from: number, to: number): boolean {
  return Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to >= 0 && from < length && to < length && from !== to;
}

function Line({ id, label, gripLabel, front, title, detail, onOpen }: { id: string; label: string; gripLabel: string; front: ReactNode; title: string; detail: string; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging ? "relative z-10 rounded-2xl bg-card shadow-lg" : "relative not-first:border-t"} data-part-row="">
    <div className="flex items-center gap-2 py-2">
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={gripLabel} className="grid size-11 shrink-0 touch-none place-items-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:w-8"><GripVertical aria-hidden="true" className="size-4" /></button>
      <button type="button" onClick={onOpen} aria-label={label} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {front}
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{title}</span>{detail && <span className="line-clamp-2 block text-sm text-muted-foreground">{detail}</span>}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></button>
    </div>
  </li>;
}

export function reconcileRowKeys(keys: readonly Keyed[], length: number): Keyed[] {
  if (keys.length === length) return [...keys];
  const used = new Set<string>();
  const next: Keyed[] = [];
  let fallback = 0;
  for (let index = 0; index < length; index++) {
    const existing = keys[index];
    if (existing && !used.has(existing.key)) {
      used.add(existing.key);
      next.push(existing);
      continue;
    }
    while (used.has(`row-fallback-${fallback}`)) fallback++;
    const key = `row-fallback-${fallback++}`;
    used.add(key);
    next.push({ key });
  }
  return next;
}

export function RowList<Row>({ tenantId, items, max, empty, events, onItems, front, words, editor, onOpenRow }: {
  tenantId: string; items: readonly Row[]; max: number; empty: Row;
  /** A dated list can be filled from the ministry's events. */
  events: boolean; onItems: (items: unknown[]) => void;
  front: (item: Row) => ReactNode; words: (item: Row) => { title: string; detail: string }; editor: (item: Row, index: number) => ReactNode;
  /** The drawer or panel shows the way back itself while a row is open. */
  onOpenRow?: (back: (() => void) | null) => void;
}) {
  const t = useTranslations("NewsletterCampaigns.fields");
  const [open, setOpen] = useState<number | null>(null), [picking, setPicking] = useState(false);
  // Keys follow the rows through a drag; a row added or removed elsewhere extends or trims the key list cleanly without render-time or effect setState.
  const [keys, setKeys] = useState<Keyed[]>(() => items.map(() => ({ key: crypto.randomUUID() })));
  const activeKeys = reconcileRowKeys(keys, items.length);
  const told = useRef(onOpenRow);
  useEffect(() => { told.current = onOpenRow; });
  const rowOpen = open !== null;
  useEffect(() => { told.current?.(rowOpen ? () => setOpen(null) : null); }, [rowOpen]);
  useEffect(() => () => told.current?.(null), []);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const dragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = activeKeys.findIndex((one) => one.key === active.id);
    const to = activeKeys.findIndex((one) => one.key === over.id);
    if (!validMoveIndices(items.length, from, to) || !validMoveIndices(activeKeys.length, from, to)) return;
    setKeys(arrayMove(activeKeys, from, to));
    onItems(arrayMove([...items], from, to));
  };
  const back = (label: string, onClick: () => void) => <Button type="button" variant="ghost" className="min-h-11 self-start px-1" onClick={onClick}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" />{label}</Button>;
  if (open !== null && items[open] !== undefined) return <div className="flex flex-col gap-3" data-part-row-open="">
    {!onOpenRow && back(t("allRows"), () => setOpen(null))}
    {editor(items[open]!, open)}
    <Button type="button" variant="ghost" className="min-h-11 self-start px-1 text-destructive hover:text-destructive" aria-label={t("removeRow", { number: open + 1 })} onClick={() => { setKeys(activeKeys.filter((_, i) => i !== open)); onItems(items.filter((_, i) => i !== open)); setOpen(null); }}><Trash2 aria-hidden="true" />{t("removeThisRow")}</Button>
  </div>;
  if (picking) return <Coming tenantId={tenantId} back={back(t("allRows"), () => setPicking(false))} onPick={(row) => { setKeys([...activeKeys, { key: crypto.randomUUID() }]); onItems([...items, row]); setPicking(false); }} />;
  return <div className="space-y-3">
    <span className="text-sm font-semibold">{t("rows")}</span>
    <div className="rounded-2xl bg-card px-2 shadow-soft">
      <DndContext id="email-rows" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}><SortableContext items={activeKeys.map((one) => one.key)} strategy={verticalListSortingStrategy}>
        <ul>{items.map((item, index) => { const { title, detail } = words(item);
          return <Line key={activeKeys[index]!.key} id={activeKeys[index]!.key} front={front(item)} title={title.trim() || t("row", { number: index + 1 })} detail={detail}
            label={t("editRow", { number: index + 1 })} gripLabel={t("dragRow", { number: index + 1 })} onOpen={() => setOpen(index)} />; })}</ul>
      </SortableContext></DndContext>
      {items.length < max && <button type="button" className="flex min-h-12 w-full items-center gap-4 border-t px-3 text-[15px] font-semibold text-[var(--hv-blue)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-add-row="" onClick={() => { setKeys([...activeKeys, { key: crypto.randomUUID() }]); onItems([...items, empty]); setOpen(items.length); }}><Plus aria-hidden="true" className="size-5" />{t("addRow")}</button>}
    </div>
    {events && items.length < max && <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-card p-3 text-start shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-from-events="" onClick={() => setPicking(true)}>
      <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-[14px]" style={{ background: emailColors.day, color: emailColors.white }}><Calendar className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{t("fromEvents")}</span><span className="block text-sm text-muted-foreground">{t("fromEventsSub")}</span></span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></button>}
  </div>;
}

function Coming({ tenantId, back, onPick }: { tenantId: string; back: ReactNode; onPick: (row: ReturnType<typeof eventRow>) => void }) {
  const t = useTranslations("NewsletterCampaigns.fields");
  const { events, retry } = useComingEvents(tenantId);
  return <div className="flex flex-col gap-1">{back}
    {events === "failed" ? <LoadFailed onRetry={retry} />
      : events?.length === 0 ? <p className="py-4 text-center text-sm text-muted-foreground" role="status">{t("noEvents")}</p>
        : events?.map((event) => <button key={event.id} type="button" className="flex min-h-12 items-center justify-between gap-3 rounded-xl px-2 text-start text-[15px] outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50" data-event-choice="" onClick={() => onPick(eventRow(event))}>
          <span className="min-w-0 truncate">{event.title}</span><Plus aria-hidden="true" className="size-4 shrink-0" /></button>)}
  </div>;
}
