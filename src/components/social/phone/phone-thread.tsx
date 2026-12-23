/** Threads (Harvest Mobile M17, Eden 12, 05, 06). Kit row 5 `repeater5` (approved 2026-12-03) needs @ui-sdk/core and @ui-sdk/react, which this repository does not install; the plan's approved alternative, a Harvest list with @dnd-kit/sortable, is used. Local changes: docs/ui-sources.md. */
"use client";
import { nearLimit } from "@/lib/social/counts";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Image as ImageIcon, Plus, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PhoneMediaStrip } from "@/components/social/phone/phone-media-strip";
import { useReason } from "@/components/social/use-reason";
import type { CharacterCount } from "@/lib/social/characters";
import type { ConnectionView, DestinationPreview } from "@/lib/social/api";
import { partAttachments, type Attachment, type ThreadPart } from "@/lib/social/composer-state";
import { platformLabels } from "@/lib/social/labels";
import { attachAccept, reorderThreadParts as reorder } from "@/lib/social/phone-composer";
import { supportsThread, type SocialPlatform } from "@/lib/social/platforms";
import { cn } from "@/lib/utils";

/** The pictures of the posts after the first: what each has, adding and removing them, and what the chosen networks say is wrong with that post. */
export type ThreadMedia = { attachments: readonly Attachment[]; add: (files: File[]) => string[]; remove: (key: string) => void; alt: (key: string, text: string) => void; problems: (index: number) => string[] };
export function useThreadMedia({ attachments, previews, selected, platform, onFiles, onRemove, onAlt }: {
  attachments: readonly Attachment[]; previews: readonly DestinationPreview[]; selected: readonly ConnectionView[]; /** null: the shared post. */ platform: SocialPlatform | null;
  onFiles: (files: File[], inPart?: boolean) => string[]; onRemove: (key: string) => void; onAlt: (key: string, text: string) => void;
}): ThreadMedia {
  const reason = useReason();
  const asking = selected.filter((connection) => platform ? connection.platform === platform : supportsThread(connection.platform));
  return { attachments, add: (files) => onFiles(files, true), remove: onRemove, alt: onAlt,
    problems: (index) => [...new Set(asking.flatMap((connection) => (previews.find((item) => item.account.id === connection.id)?.threadProblems?.find((entry) => entry.index === index - 1)?.errors ?? [])
      .map((code) => `${platformLabels[connection.platform]}: ${reason(code)}`)))] };
}

export type PhoneThreadProps = {
  media?: ThreadMedia;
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
export function PhoneThread({ media, parts, onChange, label, placeholder, count, onFocusPart, firstAside, focus }: PhoneThreadProps) {
  const list = useRef<HTMLOListElement>(null), token = focus?.token ?? 0, index = focus?.index ?? 0;
  useEffect(() => { if (token) list.current?.querySelectorAll("textarea")[index]?.focus(); }, [token, index]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const next = reorder(parts, String(active.id), over ? String(over.id) : null);
    if (next) onChange(next);
  };
  return <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={onDragEnd}>
    <SortableContext items={parts.map((part) => part.key)} strategy={verticalListSortingStrategy}>
      <ol ref={list} className="flex flex-col" data-testid="phone-thread">
        {parts.map((part, index) => <ThreadRow key={part.key} part={part} index={index} total={parts.length} label={label(index, parts.length)} placeholder={placeholder(index)}
          count={count(part.text, index)} aside={index === 0 ? firstAside : undefined} onFocus={() => onFocusPart?.(index)}
          media={index > 0 ? media : undefined} onKeys={(keys) => onChange(parts.map((item) => item.key === part.key ? { ...item, media: keys } : item))}
          onText={(text) => onChange(parts.map((item) => item.key === part.key ? { ...item, text } : item))}
          onRemove={() => { onChange(parts.filter((item) => item.key !== part.key)); onFocusPart?.(Math.max(0, index - 1)); }} />)}
      </ol>
    </SortableContext>
  </DndContext>;
}

function ThreadRow({ part, index, total, label, placeholder, count, aside, media, onKeys, onFocus, onText, onRemove }: {
  part: ThreadPart; index: number; total: number; label: string; placeholder: string; count: CharacterCount; aside?: React.ReactNode;
  media?: ThreadMedia; onKeys: (keys: string[]) => void; onFocus: () => void; onText: (text: string) => void; onRemove: () => void;
}) {
  const t = useTranslations("SocialPublish.phone"), counts = useTranslations("SocialPublish.count");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: part.key });
  const over = count.limit !== null && count.used > count.limit, id = `thread-${part.key}`;
  const picker = useRef<HTMLInputElement>(null), own = media ? partAttachments(media, part) : [], problems = media?.problems(index) ?? [];
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-testid="phone-thread-part" data-index={index}
    className={cn("py-1 [&:not(:last-child)]:border-b", isDragging && "relative z-10")}>
    <div className={cn("-mx-2 rounded-xl px-2 focus-within:ring-1 focus-within:ring-ring", isDragging && "bg-background shadow-lg")}>
    <div className="flex items-center gap-1">
      <label htmlFor={id} className="text-sm text-muted-foreground tabular-nums">{label}</label>
      <span className={cn("ml-auto text-xs tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")} data-testid="phone-thread-count">
        {nearLimit(count) ? counts("of", { used: count.used, limit: count.limit! }) : ""}</span>
      {media && <><input ref={picker} type="file" multiple accept={attachAccept.media} className="hidden" data-testid="thread-part-file"
        onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) onKeys([...(part.media ?? []), ...media.add(files)]); }} />
        <Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={t("threadPicture", { label })} onClick={() => picker.current?.click()}><ImageIcon aria-hidden="true" /></Button></>}
      {total > 1 && <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("threadMove", { label })}
        className="flex size-11 touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>}
      {total > 1 && <Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={t("threadRemove", { label })} onClick={onRemove}><X aria-hidden="true" /></Button>}
    </div>
    <div className="flex items-start gap-2">
      <Textarea id={id} value={part.text} placeholder={placeholder} onFocus={onFocus} onChange={(event) => onText(event.target.value)} aria-invalid={over || undefined}
        className="min-h-24 flex-1 resize-none border-0 bg-transparent px-0 text-[17px] shadow-none focus-visible:ring-0 dark:bg-transparent" />
      {aside}
    </div>
    {media && own.length > 0 && <div className="px-4"><PhoneMediaStrip attachments={own} onRemove={media.remove} onAlt={media.alt}
      onMove={(from, to) => { const keys = own.map((item) => item.key), [moved] = keys.splice(from, 1); keys.splice(to, 0, moved); onKeys(keys); }} /></div>}
    {problems.map((problem) => <p key={problem} role="status" className="pb-1 text-xs font-medium text-destructive" data-testid="thread-part-problem">{problem}</p>)}
    </div>
  </li>;
}

/** "+ Add to thread" under the last post (Eden 05, 06, 12). */
export function PhoneThreadAdd({ onAdd, disabled }: { onAdd: () => void; disabled?: boolean }) {
  const t = useTranslations("SocialPublish.phone");
  return <Button type="button" variant="ghost" size="responsive" className="self-start" aria-disabled={disabled || undefined} data-testid="phone-thread-add"
    onClick={() => { if (!disabled) onAdd(); }}><Plus aria-hidden="true" />{t("addToThread")}</Button>;
}
