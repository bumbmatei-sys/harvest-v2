/** Derived from Shadcn UI Kit item list-block26 (premium), registry retrieved 2026-11-27, approved 2026-11-27. Visual reference only, no kit code: the sortable row of the link in bio editor on the shadcn Item parts; docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Archive, ArrowDown, ArrowUp, GripVertical, MoreHorizontal, Pencil, Plus, RotateCcw } from "lucide-react";
import type { Pipeline, Stage, StageKind } from "@/lib/crm-deals";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { StageDot } from "./stage-badge";

type Props = {
  pipeline: Pipeline; editable: boolean; busy: boolean; kindLabel: (kind: StageKind) => string;
  /** Resolves to an error message when the new order was not saved. */
  onReorder: (stageIds: string[]) => Promise<string | null>;
  onRename: (stage: Stage) => void; onArchive: (stage: Stage, archived: boolean) => void; onAdd: () => void;
};

/**
 * A phone's stages of one pipeline: one row each with the whole name (two lines when long), dragged by the handle or moved from the row's menu, and
 * "Add stage" as the last row. Archived stages stay listed below the live ones with Restore.
 */
export function PhoneStageList({ pipeline, editable, busy, kindLabel, onReorder, onRename, onArchive, onAdd }: Props) {
  const t = useTranslations("Deals");
  const saved = pipeline.stages.filter((stage) => !stage.archivedAt), archived = pipeline.stages.filter((stage) => stage.archivedAt);
  const savedKey = saved.map((stage) => stage.id).join();
  // The dragged order shows until the saved order replaces it, so a dropped row does not jump back while saving.
  const [dragged, setDragged] = useState<{ from: string; ids: string[] } | null>(null);
  // Once the saved order has arrived (this drag's or anyone's) the dragged one is forgotten.
  if (dragged && dragged.from !== savedKey) setDragged(null);
  const live = dragged?.from === savedKey ? dragged.ids.map((id) => saved.find((stage) => stage.id === id)!) : saved;
  const ids = live.map((stage) => stage.id);
  // An arrow key scrolls at once: with a gliding page, letting go before it has settled would leave the row where it was.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, scrollBehavior: "auto" }));
  const name = (id: string | number) => pipeline.stages.find((stage) => stage.id === id)?.name ?? "";
  const place = (id: string | number) => ({ position: ids.indexOf(String(id)) + 1, total: ids.length });
  const announcements: Announcements = {
    onDragStart: ({ active }) => t("dragStarted", { stage: name(active.id) }),
    onDragOver: ({ active, over }) => over ? t("dragMovedTo", { stage: name(active.id), ...place(over.id) }) : undefined,
    onDragEnd: ({ active, over }) => over ? t("dragDropped", { stage: name(active.id), ...place(over.id) }) : t("stageDragCancelled", { stage: name(active.id) }),
    onDragCancel: ({ active }) => t("stageDragCancelled", { stage: name(active.id) }),
  };
  async function reorder(next: string[]) {
    setDragged({ from: savedKey, ids: next });
    if (await onReorder(next)) setDragged(null);
  }
  function drop({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    void reorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  }
  return <DndContext id={`stages-${pipeline.id}`} sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={drop}
    accessibility={{ announcements, screenReaderInstructions: { draggable: t("dragInstructions") } }}>
    <ul aria-label={t("stagesOf", { pipeline: pipeline.name })} data-phone-stages="" className="divide-y">
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {live.map((stage, index) => <StageRow key={stage.id} stage={stage} draggable={editable} busy={busy} meta={kindLabel(stage.kind).toLowerCase() === stage.name.trim().toLowerCase() ? null : kindLabel(stage.kind)}
          menu={editable ? <>
            <DropdownMenuItem className="min-h-11" onSelect={() => onRename(stage)}><Pencil aria-hidden="true" />{t("renameStage")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={index === 0} onSelect={() => void reorder(arrayMove(ids, index, index - 1))}><ArrowUp aria-hidden="true" />{t("moveUp")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={index === live.length - 1} onSelect={() => void reorder(arrayMove(ids, index, index + 1))}><ArrowDown aria-hidden="true" />{t("moveDown")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={() => onArchive(stage, true)}><Archive aria-hidden="true" />{t("removeStage")}</DropdownMenuItem>
          </> : null} />)}
      </SortableContext>
      {archived.map((stage) => <StageRow key={stage.id} stage={stage} draggable={false} busy={busy} meta={t("removedStage")}
        menu={editable ? <DropdownMenuItem className="min-h-11" onSelect={() => onArchive(stage, false)}><RotateCcw aria-hidden="true" />{t("restoreStage")}</DropdownMenuItem> : null} />)}
      {editable && <li><Button type="button" variant="ghost" className="min-h-12 w-full justify-start gap-3 rounded-none px-4 text-primary" disabled={saved.length >= 20} onClick={onAdd}>
        <Plus aria-hidden="true" />{t("addStage")}</Button></li>}
    </ul>
  </DndContext>;
}

function StageRow({ stage, draggable, busy, meta, menu }: { stage: Stage; draggable: boolean; busy: boolean; meta: string | null; menu: React.ReactNode }) {
  const t = useTranslations("Deals");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: stage.id, disabled: !draggable || busy });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-stage-row={stage.id}
    className={cn("bg-card", isDragging && "relative z-10 shadow-soft", stage.archivedAt && "text-muted-foreground")}>
    <Item size="sm" className="min-h-14 flex-nowrap gap-2 rounded-none border-0 py-1.5 pr-2 pl-1">
      {draggable ? <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("dragStage", { stage: stage.name })}
        className="flex size-11 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
        : <span aria-hidden="true" className="w-3 shrink-0" />}
      <StageDot color={stage.color} className="size-3" />
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="line-clamp-2 w-full font-medium break-words">{stage.name}</ItemTitle>
        {meta && <ItemDescription className="text-xs">{meta}</ItemDescription>}
      </ItemContent>
      {menu && <ItemActions><DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-11" disabled={busy} aria-label={t("stageActions", { stage: stage.name })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">{menu}</DropdownMenuContent>
      </DropdownMenu></ItemActions>}
    </Item>
  </li>;
}
