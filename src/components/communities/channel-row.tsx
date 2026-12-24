"use client";
/** Reuse only: the app tile, the shared soft row card and @dnd-kit sorting (as in the link in bio tabs editor); no kit code. The drawing: docs/design/reference/communities/. */
import type { ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

/** The one look of a channel in the community editor, for posts and chat: a soft card of rows, each with its menu, and "New" as the last row. */
export const channelCard = "rounded-[20px] bg-card px-3 shadow-soft";
export const rowLine = "flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] py-1.5 last:border-b-0";

/** The list whose rows move by their handle (mouse, touch or keyboard); the row menu's Move up and Move down stay. */
export function ChannelList({ ids, onMove, children, ...props }: Omit<React.ComponentProps<"ul">, "children"> & { ids: string[]; /** How many places the row moved, down being positive. */ onMove: (id: string, by: number) => void; children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  return <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={({ active, over }) => {
    const by = over ? ids.indexOf(String(over.id)) - ids.indexOf(String(active.id)) : 0;
    if (by) onMove(String(active.id), by);
  }}>
    <SortableContext items={ids} strategy={verticalListSortingStrategy}><ul {...props}>{children}</ul></SortableContext>
  </DndContext>;
}

export function ChannelRow({ id, tone, icon, emoji, name, sub, menu, drag, children }: {
  id: string; tone: PhoneTone; icon: LucideIcon; /** Drawn on the tile in place of the icon. */ emoji: string | null; name: ReactNode; sub?: ReactNode; menu?: ReactNode;
  /** The handle's name; absent where the row cannot move. */ drag?: string;
  /** Takes the place of the name while it is being renamed. */ children?: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !drag });
  return <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn(rowLine, isDragging && "relative z-10 bg-card")} data-channel-row={id}>
    {emoji ? <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-muted text-lg">{emoji}</span> : <AppTile app={{ icon, tone }} className="size-9" />}
    {children ?? <span className="min-w-0 flex-1"><span className="block text-[15px] font-medium [&:not(:has(button))]:truncate">{name}</span>{sub && <span className="block truncate text-[13px] text-muted-foreground">{sub}</span>}</span>}
    {drag && !children && <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={drag}
      className="grid size-11 shrink-0 touch-none place-items-center rounded-full text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>}
    {menu}
  </li>;
}

export function NewChannelRow({ label, className, ...props }: Omit<React.ComponentProps<"button">, "children"> & { label: string }) {
  return <button type="button" {...props} className={cn(rowLine, "w-full text-start text-[15px] font-medium text-[var(--hv-blue)] dark:text-[color-mix(in_srgb,var(--hv-blue)_55%,var(--foreground))] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50", className)}>
    <span className="grid size-9 shrink-0 place-items-center"><Plus aria-hidden="true" className="size-4" /></span>{label}</button>;
}
