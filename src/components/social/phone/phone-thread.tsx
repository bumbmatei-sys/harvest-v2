/** Threads (Harvest Mobile M17, Eden 12, 05, 06). Kit row 5 `repeater5` (approved 2026-12-03) needs @ui-sdk/core and @ui-sdk/react, which this repository does not install; the plan's approved alternative, a Harvest list with @dnd-kit/sortable, is used. Local changes: docs/ui-sources.md. */
"use client";
import { nearLimit } from "@/lib/social/counts";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { CharacterCount } from "@/lib/social/characters";
import type { ThreadPart } from "@/lib/social/composer-state";
import { reorderThreadParts } from "@/lib/social/phone-composer";
import { cn } from "@/lib/utils";

export type PhoneThreadProps = {
  parts: readonly ThreadPart[]; onChange: (parts: ThreadPart[]) => void;
  /** "1/3" on the shared tab, "Post 1 of 3 · X" on a platform card. */
  label: (index: number, total: number) => string;
  placeholder: (index: number) => string;
  count: (text: string, index: number) => CharacterCount;
  onFocusPart?: (index: number) => void;
  /** Shown at the right of the first post (the dictation button on the shared tab). */
  firstAside?: React.ReactNode;
  /** Moves focus to this post whenever the token changes (after "Add to thread"). */
  focus?: { index: number; token: number };
};

/**
 * The posts of one thread, listed with hairlines between them: each has its label, its own counter, a drag handle (touch, mouse and keyboard) and × to
 * remove it, then its text. The focused post gets a thin ring. The first post can be removed too while others follow it (the next one moves up).
 */
export function PhoneThread({ parts, onChange, label, placeholder, count, onFocusPart, firstAside, focus }: PhoneThreadProps) {
  const list = useRef<HTMLOListElement>(null), token = focus?.token ?? 0, index = focus?.index ?? 0;
  useEffect(() => { if (token) list.current?.querySelectorAll("textarea")[index]?.focus(); }, [token, index]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const next = reorderThreadParts(parts, String(active.id), over ? String(over.id) : null);
    if (next) onChange(next);
  };
  return <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={onDragEnd}>
    <SortableContext items={parts.map((part) => part.key)} strategy={verticalListSortingStrategy}>
      <ol ref={list} className="flex flex-col" data-testid="phone-thread">
        {parts.map((part, index) => <ThreadRow key={part.key} part={part} index={index} total={parts.length} label={label(index, parts.length)} placeholder={placeholder(index)}
          count={count(part.text, index)} aside={index === 0 ? firstAside : undefined} onFocus={() => onFocusPart?.(index)}
          onText={(text) => onChange(parts.map((item) => item.key === part.key ? { ...item, text } : item))}
          onRemove={() => { onChange(parts.filter((item) => item.key !== part.key)); onFocusPart?.(Math.max(0, index - 1)); }} />)}
      </ol>
    </SortableContext>
  </DndContext>;
}

function ThreadRow({ part, index, total, label, placeholder, count, aside, onFocus, onText, onRemove }: {
  part: ThreadPart; index: number; total: number; label: string; placeholder: string; count: CharacterCount; aside?: React.ReactNode;
  onFocus: () => void; onText: (text: string) => void; onRemove: () => void;
}) {
  const t = useTranslations("SocialPublish.phone"), counts = useTranslations("SocialPublish.count");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: part.key });
  const over = count.limit !== null && count.used > count.limit, id = `thread-${part.key}`;
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-testid="phone-thread-part" data-index={index}
    className={cn("py-1 [&:not(:last-child)]:border-b", isDragging && "relative z-10")}>
    <div className={cn("-mx-2 rounded-xl px-2 focus-within:ring-1 focus-within:ring-ring", isDragging && "bg-background shadow-lg")}>
    <div className="flex items-center gap-1">
      <label htmlFor={id} className="text-sm text-muted-foreground tabular-nums">{label}</label>
      <span className={cn("ml-auto text-xs tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")} data-testid="phone-thread-count">
        {nearLimit(count) ? counts("of", { used: count.used, limit: count.limit! }) : ""}</span>
      {total > 1 && <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("threadMove", { label })}
        className="flex size-11 touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>}
      {total > 1 && <Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={t("threadRemove", { label })} onClick={onRemove}><X aria-hidden="true" /></Button>}
    </div>
    <div className="flex items-start gap-2">
      <Textarea id={id} value={part.text} placeholder={placeholder} onFocus={onFocus} onChange={(event) => onText(event.target.value)} aria-invalid={over || undefined}
        className="min-h-24 flex-1 resize-none border-0 bg-transparent px-0 text-[17px] shadow-none focus-visible:ring-0 dark:bg-transparent" />
      {aside}
    </div>
    </div>
  </li>;
}

/** "+ Add to thread" under the last post (Eden 05, 06, 12). */
export function PhoneThreadAdd({ onAdd, disabled }: { onAdd: () => void; disabled?: boolean }) {
  const t = useTranslations("SocialPublish.phone");
  return <Button type="button" variant="ghost" size="responsive" className="self-start" aria-disabled={disabled || undefined} data-testid="phone-thread-add"
    onClick={() => { if (!disabled) onAdd(); }}><Plus aria-hidden="true" />{t("addToThread")}</Button>;
}
