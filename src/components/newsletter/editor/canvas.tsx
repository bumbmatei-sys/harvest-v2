/** Harvest-owned: the email as its readers see it, edited in place (approved drawing, docs/design/reference/newsletter/editor). Every block is the
 *  renderer's own HTML, the same that is sent; the texts it marks can be typed where they stand. Tapping a block shows its bar. */
"use client";
import dynamic from "next/dynamic";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Bold, ChevronDown, ChevronUp, Copy, Ellipsis, GripVertical, Heading2, Heading3, ImagePlus, Italic, Link as LinkIcon, List, Pencil, Plus, Quote, Trash2 } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { publicFilePath } from "@/lib/files";
import { documentFileIds, type EmailBlock, type EmailDocument } from "@/lib/email/blocks";
import { renderEmail } from "@/lib/email/render";
import { emailColors } from "@/lib/email/email-theme-registry";
import { useAppDark } from "@/hooks/use-app-dark";
import { safeHref } from "@/lib/rich-text";
import { fit, maxLength } from "@/lib/email/limits";
import { caretAt, drawPills, leavePill, marked, readText, writeText, type Tag } from "@/components/newsletter/editor/merge-text";
import { cn } from "@/lib/utils";

const InlineText = dynamic(() => import("@/components/newsletter/editor/inline-text"), { ssr: false });

export const COVER = "cover";
/** While editing: the email's tables as a mail program draws them (the app's own table style would square off every round corner), only the chosen part
 *  wears a frame, and its card shows no second edge. */
const editingCss = "[data-email-canvas] table{border-collapse:separate;border-spacing:0}[data-email-canvas] table,[data-email-canvas] table *{box-sizing:content-box}[data-email-canvas] [data-edit]:focus,[data-email-canvas] [data-edit]:focus-visible{outline:none;box-shadow:none}[data-email-canvas] [data-chosen] .em-card{box-shadow:none!important}";
type TagNames = Record<Tag, string>;
const greetingOnly = (block: EmailBlock) => block.type === "text" && block.doc.content.length === 2 && block.doc.content.every((node, i) => node.type === "paragraph" && !!node.content?.length === (i === 0));
type Patch = (id: string, patch: Record<string, unknown>, key?: string) => void;
/** A patch for the field a text came from: a field of the block, or of one of its rows ("items.1.title"). */
export function fieldPatch(block: EmailBlock, field: string, value: string): Record<string, unknown> {
  const [name, index, key] = field.split(".");
  if (index === undefined) return { [name!]: value };
  const items = (block as unknown as { items: Record<string, unknown>[] }).items;
  return { items: items.map((item, i) => i === Number(index) ? { ...item, [key!]: value } : item) };
}
const fieldNames: Record<string, string> = { heading: "heading", text: "text", kicker: "kicker", buttonLabel: "buttonLabel", label: "label", title: "title", detail: "detail", cite: "cite", role: "role", name: "name", reference: "reference", note: "note", line: "line", passage: "passage", month: "month", weekday: "weekday", day: "day", declineLabel: "buttonLabel" };
/** The blocks with a picture of their own that a tap changes. */
const pictured: ReadonlySet<EmailBlock["type"]> = new Set(["hero", "verse", "image", "video", "signoff", "imageText"]);

/** Read the stored-text caret offset inside an editable element (matching caretAt/readText for merge pills and line breaks). */
function readCaretOffset(element: HTMLElement): number | null {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.endContainer)) return null;
  const before = range.cloneRange();
  before.selectNodeContents(element);
  before.setEnd(range.endContainer, range.endOffset);
  return readText(before.cloneContents() as unknown as Element).length;
}

/** One part in the list, which can be dragged by the grip in its toolbar. */
function Part({ id, gripLabel, hold, children, className, ...props }: Omit<React.ComponentProps<"li">, "children" | "id"> & { id: string; gripLabel: string; /** The whole part is the handle, after a long press. */ hold: boolean; children: (grip: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const ref = useCallback((element: HTMLLIElement | null) => { setNodeRef(element); }, [setNodeRef]);
  const grip = <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={gripLabel}
    className="grid size-11 touch-none place-items-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>;
  const handleTouchStart: React.TouchEventHandler<HTMLLIElement> | undefined = hold
    ? (event) => {
      const target = event.target as HTMLElement | null;
      // Never start a block drag while the person is tapping or selecting inside editable text or a control.
      if (target?.closest("[data-edit], [contenteditable='true'], [contenteditable='plaintext-only'], input, textarea, button, a")) return;
      (listeners?.onTouchStart as React.TouchEventHandler<HTMLLIElement> | undefined)?.(event);
    }
    : undefined;
  return <li ref={ref} style={{ transform: CSS.Translate.toString(transform), transition }} data-block={id} className={cn(className, isDragging && "z-20 opacity-80")} onTouchStart={handleTouchStart} {...props}>{children(grip)}</li>;
}

/** The chosen part's outline. It follows what is drawn (a card ends before the space under it), 4px outside. */
const Frame = memo(function Frame({ quiet = false }: { quiet?: boolean }) {
  const node = useRef<HTMLSpanElement>(null), [gap, setGap] = useState({ top: 0, bottom: 0 });
  useLayoutEffect(() => {
    const body = node.current?.parentElement;
    if (!body) return;
    const measure = () => {
      const boxes = [...body.querySelectorAll(":scope > [data-drawn] > table > tbody > tr > td > *")].map((one) => one.getBoundingClientRect()).filter((box) => box.height > 0);
      const outer = body.getBoundingClientRect();
      const next = boxes.length ? { top: Math.round(Math.min(...boxes.map((box) => box.top)) - outer.top), bottom: Math.round(outer.bottom - Math.max(...boxes.map((box) => box.bottom))) } : { top: 0, bottom: 0 };
      setGap((now) => now.top === next.top && now.bottom === next.bottom ? now : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    body.addEventListener("load", measure, true);
    return () => { observer.disconnect(); body.removeEventListener("load", measure, true); };
  }, []);
  return <span ref={node} aria-hidden="true" data-frame="" className={cn("pointer-events-none absolute -inset-x-1 z-10", quiet ? "rounded-xl border border-border/60" : "rounded-[26px] border-[2.5px] border-[var(--hv-blue)]")} style={{ top: gap.top - 4, bottom: gap.bottom - 4 }} />;
});

/** How much of the bottom of the screen the on-screen keyboard covers. */
function useKeyboardHeight(active: boolean) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!active || !view) return;
    const measure = () => {
      const next = Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop));
      setHeight((prev) => prev === next ? prev : next);
    };
    view.addEventListener("resize", measure); view.addEventListener("scroll", measure);
    measure();
    return () => { view.removeEventListener("resize", measure); view.removeEventListener("scroll", measure); };
  }, [active]);
  return height;
}

/** The email's own dark colours, as the sent message carries them, for the canvas while the app is in dark. */
const nightRules = (night: string) => night.replace(/(^|\})(\.em-)/g, "$1[data-email-canvas] $2") + night.replace(/^[\s\S]*?(?=\.em-bg\{)/, "").replace(/\}[\s\S]*$/, "}").replace(".em-bg{", "[data-email-canvas].em-bg{");

/** What a part keeps under a text's field name. */
function fieldValue(block: EmailBlock, field: string) {
  const [name, index, key] = field.split("."), record = block as unknown as Record<string, unknown>;
  const value = index === undefined ? record[name!] : (record.items as Record<string, unknown>[] | undefined)?.[Number(index)]?.[key!];
  return typeof value === "string" ? value : "";
}
/** The header with no title of its own shows the ministry's name, which is not stored. */
const stored = (block: EmailBlock, field: string) => block.type === "header" && field === "title" && !block.title.trim() ? "{{ministryName}}" : fieldValue(block, field);

/** One block's HTML, as sent. It is not redrawn while the person types in it, so typing is never disturbed; it is redrawn at once when it becomes
 *  chosen (its words are then shown with the merge tags, not a reader's names) and when the stored words differ from the drawn ones (Undo). */
const Drawn = memo(function Drawn({ html, block, chosen, labels, names, onPatch, onPicture }: { html: string; block: EmailBlock; chosen: boolean; labels: (field: string) => string; names: TagNames; onPatch: Patch; onPicture: (id: string) => void }) {
  const node = useRef<HTMLDivElement>(null), shown = useRef({ html: "", chosen: false, words: {} as Record<string, string> });
  const composing = useRef(false);
  const latest = useRef({ block, chosen, onPatch, onPicture, names });
  useEffect(() => { latest.current = { block, chosen, onPatch, onPicture, names }; });
  useLayoutEffect(() => {
    const element = node.current;
    if (!element || composing.current) return;
    const active = document.activeElement as HTMLElement | null, inside = Boolean(active && element.contains(active));
    const texts = () => [...element.querySelectorAll<HTMLElement>("[data-edit]")];
    const stale = shown.current.html !== html || shown.current.chosen !== chosen;
    const redraw = stale && (!inside || shown.current.chosen !== chosen || texts().some((text) => shown.current.words[text.dataset.edit!] !== stored(block, text.dataset.edit!)));
    // Preserve the exact field and caret offset across unavoidable redraws (e.g. Undo/Redo or selecting).
    const activeEdit = redraw && inside ? (active!.closest<HTMLElement>("[data-edit]") ?? active!.querySelector<HTMLElement>("[data-edit]")) : null;
    const held = activeEdit?.dataset.edit;
    const savedOffset = activeEdit ? readCaretOffset(activeEdit) : null;
    if (redraw) {
      element.innerHTML = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate">${html}</table>`;
      // Nothing here goes anywhere: without an address a link neither takes the focus nor asks to leave the page.
      for (const link of element.querySelectorAll("a[href]")) link.removeAttribute("href");
      if (chosen) texts().forEach(drawPills);
      shown.current = { html, chosen, words: Object.fromEntries(texts().map((text) => [text.dataset.edit!, stored(block, text.dataset.edit!)])) };
    }
    for (const text of texts()) {
      if (chosen) { text.setAttribute("contenteditable", "plaintext-only"); text.setAttribute("role", "textbox"); text.setAttribute("aria-label", labels(text.dataset.edit!)); }
      else { text.removeAttribute("contenteditable"); text.removeAttribute("role"); text.removeAttribute("aria-label"); }
    }
    if (pictured.has(block.type)) for (const picture of element.querySelectorAll("img, [background], [data-face]")) picture.setAttribute("data-canvas-picture", "");
    const again = held && chosen ? texts().find((text) => text.dataset.edit === held) : undefined;
    if (again) caretAt(again, Math.min(savedOffset ?? readText(again).length, readText(again).length));
  });
  useEffect(() => {
    const element = node.current;
    if (!element) return;
    const onCompositionStart = () => { composing.current = true; };
    const onCompositionEnd = (event: Event) => { composing.current = false; typed(event); };
    const typed = (event: Event) => {
      if (composing.current) return;
      const target = (event.target as HTMLElement).closest<HTMLElement>("[data-edit]");
      if (!target) return;
      const { block: now, onPatch: patch, names: tags } = latest.current, field = target.dataset.edit!;
      // Past its limit the email could not be saved: a new letter that does not fit is not taken, and nothing that stood there is lost.
      const value = readText(target), held = fit(shown.current.words[field] ?? stored(now, field), value, maxLength(now.type, field));
      // What was drawn no longer says what the text says: Undo must be able to draw it again. The words typed here are the ones it shows.
      shown.current = { ...shown.current, html: "", words: { ...shown.current.words, [field]: held.value } };
      if (held.value !== value) { writeText(target, held.value, tags); caretAt(target, held.caret!); }
      patch(now.id, fieldPatch(now, field, held.value), `${now.id}-${field}`);
    };
    // A link or a button in the email is text to edit here, never somewhere to go.
    const tapped = (event: Event) => {
      const target = event.target as HTMLElement;
      if (target.closest("a")) event.preventDefault();
      if (latest.current.chosen && target.closest("[data-canvas-picture]") && !target.closest("[data-edit]")) latest.current.onPicture(latest.current.block.id);
    };
    const moved = () => { if (!composing.current) leavePill(element); };
    element.addEventListener("compositionstart", onCompositionStart);
    element.addEventListener("compositionend", onCompositionEnd);
    element.addEventListener("input", typed); element.addEventListener("click", tapped); document.addEventListener("selectionchange", moved);
    // Also at the key itself: the browser reports a tap's selection a moment later than a fast typist's first letter.
    element.addEventListener("keydown", moved);
    return () => {
      element.removeEventListener("compositionstart", onCompositionStart);
      element.removeEventListener("compositionend", onCompositionEnd);
      element.removeEventListener("input", typed); element.removeEventListener("click", tapped); element.removeEventListener("keydown", moved); document.removeEventListener("selectionchange", moved);
    };
  }, []);
  return <div ref={node} data-drawn="" />;
});

export function findScrollableAncestor(element: HTMLElement | null): HTMLElement | null {
  let current = element?.parentElement ?? null;
  while (current) {
    const style = getComputedStyle(current);
    const canScrollY = /(auto|scroll|overlay)/.test(style.overflowY);
    if (canScrollY && current.scrollHeight > current.clientHeight) return current;
    current = current.parentElement;
  }
  return null;
}

export function resolveReorderIndices(ids: readonly string[], activeId: string, overId: string): { from: number; to: number } | null {
  if (activeId === overId) return null;
  const from = ids.indexOf(activeId);
  const to = ids.indexOf(overId);
  if (from < 0 || to < 0 || from >= ids.length || to >= ids.length || from === to) return null;
  return { from, to };
}

export function EmailCanvas({ tenantId, doc, firstName, ministryName, selected, onSelect, onPatch, onRemove, onMove, onCopy, onAdd, onOpenPart, onPicture, onReorder, onEditorReady, onRemoveEmpty, onArrowEdge, onSlashInsert, focusRequest, onFocusRequestHandled, disabled, grip, toolsHidden, mode = "email", showCover = true }: {
  tenantId: string; doc: EmailDocument; firstName: string; ministryName: string; selected: string | null; onSelect: (id: string | null) => void; onPatch: Patch;
  onRemove: (id: string) => void; onMove: (id: string, by: number) => void; onCopy: (id: string) => void; /** A new block under this one. */ onAdd: () => void;
  /** Dragging by the grip. */ onReorder: (from: number, to: number) => void; /** "Edit": every setting of the block. */ onOpenPart: (id: string) => void; onPicture: (id: string) => void;
  /** Lifecycle-driven focus callback when an inline rich-text editor mounts/unmounts. */ onEditorReady?: (blockId: string, editor: Editor | null) => void;
  /** Article mode: remove an empty text block on Backspace and return true if handled. */ onRemoveEmpty?: (blockId: string) => boolean;
  /** Article mode: move focus to the previous (-1) or next (+1) text block at edges; return true if handled. */ onArrowEdge?: (blockId: string, direction: -1 | 1) => boolean;
  /** Article mode: typing "/" at the start of an empty paragraph triggers block insertion below. */ onSlashInsert?: (blockId: string, paragraphIndex: number) => void;
  /** Imperative focus target for a text block (e.g. Title Enter handoff or cross-block arrow navigation). */ focusRequest?: { blockId: string; where: "start" | "end"; seq: number } | null;
  onFocusRequestHandled?: (seq: number) => void;
  disabled?: boolean; /** A pop-up is open over the email. */ toolsHidden?: boolean; /** Computer only: the drag handle for the chosen block. */ grip?: boolean;
  /** Reused by Writing with email-only chrome (unsubscribe footer, greeting hint, merge-tag pills) hidden. */ mode?: "email" | "article";
  /** Whether to render the canvas cover control (hidden when a host editor such as BlogEditor owns the cover). */ showCover?: boolean;
}) {
  const isArticle = mode === "article";
  const docked = !grip, keyboard = useKeyboardHeight(docked);
  const dark = useAppDark();
  const t = useTranslations("NewsletterCampaigns.canvas"), types = useTranslations("NewsletterCampaigns.blocks"), rich = useTranslations("NewsletterCampaigns.fields"), rt = useTranslations("RichText");
  const [editor, setEditor] = useState<Editor | null>(null), [linking, setLinking] = useState(false);
  // One bar at a time on a text block: the letters' tools while its words are being written, the block's otherwise.
  const writing = useEditorState({ editor, selector: ({ editor: now }) => Boolean(now && !now.isDestroyed && now.isFocused) });
  const insert = useTranslations("NewsletterCampaigns.editor"), names = useMemo(() => ({ firstName: insert("firstName"), ministryName: insert("ministryName") }), [insert]);
  const selectedRef = useRef(selected);
  const onEditorReadyRef = useRef(onEditorReady);
  useEffect(() => {
    selectedRef.current = selected;
    onEditorReadyRef.current = onEditorReady;
  }, [selected, onEditorReady]);
  // Choosing a part takes the last one's tools out of the page and puts this one's in. The part being chosen stays where it is under the finger or pointer:
  // the page scrolls by what it would have moved.
  const held = useRef<{ part: HTMLElement; top: number } | null>(null);
  const choose = (id: string, part: HTMLElement) => {
    if (id !== selected) held.current = { part, top: part.getBoundingClientRect().top };
    onSelect(id);
  };
  useLayoutEffect(() => {
    const was = held.current;
    held.current = null;
    if (!was?.part.isConnected) return;
    const moved = was.part.getBoundingClientRect().top - was.top;
    if (Math.abs(moved) >= 1) (findScrollableAncestor(was.part) ?? window).scrollBy({ top: moved, behavior: "instant" });
  }, [selected]);
  const keepEditor = useCallback((next: Editor | null) => {
    setEditor(next);
    if (selectedRef.current) onEditorReadyRef.current?.(selectedRef.current, next);
  }, []);
  const images = useMemo(() => new Map(documentFileIds(doc).map((id) => [id, publicFilePath(tenantId, id)])), [doc, tenantId]);
  const [openedOn] = useState(() => new Date());
  const context = useMemo(() => ({ unsubscribe: "https://preview.example.test/unsubscribe", preview: true, editing: true, sentOn: openedOn, images }), [images, openedOn]);
  // As a reader gets it, and, only when a non-text block is selected in email mode, with merge tags marked as pills.
  const read = useMemo(() => renderEmail(doc, { ...context, firstName, ministryName }), [doc, context, firstName, ministryName]);
  const pills = useMemo(() => ({ firstName: names.firstName, ministryName: ministryName || names.ministryName }), [names, ministryName]);
  const selectedBlock = useMemo(() => selected ? doc.blocks.find((block) => block.id === selected) : undefined, [doc.blocks, selected]);
  const needsTyping = Boolean(!isArticle && selectedBlock && selectedBlock.type !== "text" && !disabled);
  const typing = useMemo(() => needsTyping ? renderEmail(doc, { ...context, firstName: marked("firstName", pills.firstName), ministryName: marked("ministryName", pills.ministryName) }) : null, [needsTyping, doc, context, pills]);
  const labels = useCallback((field: string) => rich(fieldNames[field.split(".").at(-1)!] ?? "text"), [rich]);
  // An arrow key scrolls at once: with a gliding page, letting go before it has settled would leave the block where it was.
  useEffect(() => {
    if (!editor || !docked) return;
    const clear = () => requestAnimationFrame(() => {
      const bar = document.querySelector("[data-canvas-toolbar]")?.getBoundingClientRect();
      if (!bar || editor.isDestroyed || !editor.isFocused) return;
      const caret = editor.view.coordsAtPos(editor.state.selection.head);
      if (caret.bottom > bar.top - 8 && caret.top < bar.bottom) {
        const delta = caret.bottom - bar.top + 16;
        const scroller = findScrollableAncestor(editor.view.dom as HTMLElement);
        if (scroller) scroller.scrollBy({ top: delta });
        else window.scrollBy({ top: delta });
      }
    });
    editor.on("selectionUpdate", clear); editor.on("focus", clear);
    return () => { editor.off("selectionUpdate", clear); editor.off("focus", clear); };
  }, [editor, docked]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, scrollBehavior: "auto" }));
  const ids = useMemo(() => doc.blocks.map((block) => block.id), [doc.blocks]);
  const dragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return;
    const move = resolveReorderIndices(ids, String(active.id), String(over.id));
    if (move) onReorder(move.from, move.to);
  };
  const hint = (words: string, mark: string) => <span className="em-muted block px-4 py-2 text-[15px]" style={{ color: emailColors.muted }} {...{ [mark]: "" }}>{words}</span>;

  return <div data-email-canvas="" className={cn("em-bg relative", isArticle ? "rounded-none px-0 py-2 shadow-none" : "rounded-[20px] px-2 py-2 shadow-soft sm:px-4")} style={{ fontFamily: read.font, background: read.canvas, color: emailColors.ink }} inert={disabled || undefined}>
    <style>{read.css}</style>
    <style>{editingCss}</style>
    {dark && <style>{nightRules(read.night)}</style>}
    {showCover && (doc.cover ? <div onPointerDown={() => onSelect(COVER)}><button type="button" onClick={() => onPicture(COVER)} data-canvas-picture="" className="block aspect-[16/9] w-full overflow-hidden rounded-[22px] bg-muted/40 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {/* eslint-disable-next-line @next/next/no-img-element -- the email's own cover, shown as the reader gets it */}
      <img src={doc.cover.fileId ? publicFilePath(tenantId, doc.cover.fileId) : doc.cover.imageUrl} alt={doc.cover.alt} width={600} height={338} className="block size-full object-cover" /></button></div>
      : !disabled && <button type="button" onClick={() => onPicture(COVER)} data-add-cover="" className="em-muted flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" style={{ color: emailColors.muted }}>
        <ImagePlus aria-hidden="true" className="size-4" />{t("addCover")}</button>)}
    <DndContext id="email-parts" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}><SortableContext items={ids} strategy={verticalListSortingStrategy}>
    <ol aria-label={t("parts", { count: doc.blocks.length })} className="flex flex-col">
      {doc.blocks.map((block, index) => { const chosen = selected === block.id && !disabled, label = types(block.type);
        const html = (chosen && typing ? typing : read).parts[index + 1] ?? "";
        return <Part key={block.id} id={block.id} hold={!grip && !disabled} gripLabel={t("drag", { label })} data-block-type={block.type} data-chosen={selected === block.id || undefined} aria-label={label}
          onFocusCapture={(event) => choose(block.id, event.currentTarget)} onClick={(event) => choose(block.id, event.currentTarget)}
          className={cn("relative p-1.5", selected === block.id && "z-10")}>
          {(handle) => <>
            <div className="relative" data-part-body="">
            {selected === block.id && <Frame quiet={isArticle} />}
            {block.type === "text" && chosen
              ? <div className="em-ink relative px-1.5 py-2 text-[17px] leading-[26px] sm:px-3.5"><InlineText names={pills} value={block.doc} label={rich("richText")} onEditor={keepEditor} onChange={(next) => onPatch(block.id, { doc: next }, `${block.id}-doc`)}
                  onRemoveEmpty={isArticle && onRemoveEmpty ? () => onRemoveEmpty(block.id) : undefined}
                  onArrowEdge={isArticle && onArrowEdge ? (direction) => onArrowEdge(block.id, direction) : undefined}
                  onSlashInsert={isArticle && onSlashInsert ? (paragraphIndex) => onSlashInsert(block.id, paragraphIndex) : undefined}
                  focusRequest={isArticle && focusRequest?.blockId === block.id ? { where: focusRequest.where, seq: focusRequest.seq } : null}
                  onFocusRequestHandled={isArticle ? onFocusRequestHandled : undefined} />
                {!block.doc.content.some((node) => "content" in node && node.content?.length) && <span aria-hidden="true" className="em-muted pointer-events-none absolute inset-x-3.5 top-2" style={{ color: emailColors.muted }} data-text-hint="">{t("writeHere")}</span>}</div>
              : html ? <Drawn html={html} block={block} chosen={chosen} labels={labels} names={pills} onPatch={onPatch} onPicture={onPicture} />
                : hint(block.type === "text" ? t("writeHere") : label, block.type === "text" ? "data-text-hint" : "data-empty-part")}
            {/* A new newsletter's greeting with nothing under it yet: the hint shows where to write. */}
            {!isArticle && !chosen && !disabled && greetingOnly(block) && hint(t("writeNews"), "data-news-hint")}
            </div>
            {chosen && !toolsHidden && <>
              {/* Kept in clear flow under the selected block so toolbar and add-below never collide or obscure adjacent blocks. */}
              <div role="toolbar" aria-label={t("toolbar", { label })} data-canvas-toolbar="" style={docked ? { bottom: keyboard ? keyboard + 8 : "calc(5.5rem + env(safe-area-inset-bottom))" } : { bottom: 16 }}
                className={cn("sticky z-20 mx-auto mt-1.5 flex w-fit max-w-full flex-col items-center gap-1", isArticle && "max-w-[calc(100vw-2rem)]")}>
                {block.type === "text" && (writing || linking) ? <div className={cn("flex max-w-full flex-wrap items-center justify-center rounded-3xl border bg-popover p-1 text-popover-foreground shadow-lg", isArticle && "max-w-full overflow-x-auto p-1.5")}><TextTools editor={editor} rich={isArticle} onLinking={setLinking} labels={{ bold: rt("bold"), italic: rt("italic"), link: rt("link"), address: rt("linkAddress"), add: rt("addLink"), unlink: rt("unlink"), ...(isArticle ? { h2: rt("h2"), h3: rt("h3"), bullet: rt("bullet"), quote: rt("quote") } : {}) }} />
                  {isArticle && <Tool label={rich("addBelow")} onClick={onAdd}><Plus aria-hidden="true" /></Tool>}
                  <Tool label={t("blockTools")} onClick={() => editor?.commands.blur()}><Ellipsis aria-hidden="true" /></Tool></div>
                : <div className={cn("flex max-w-full flex-wrap items-center justify-center rounded-3xl border bg-popover p-1 text-popover-foreground shadow-lg", isArticle && "max-w-full overflow-x-auto p-1.5")}>
                  <Tool label={rich("moveUp", { label })} disabled={index === 0} onClick={() => onMove(block.id, -1)}><ChevronUp aria-hidden="true" /></Tool>
                  <Tool label={rich("moveDown", { label })} disabled={index === doc.blocks.length - 1} onClick={() => onMove(block.id, 1)}><ChevronDown aria-hidden="true" /></Tool>
                  {grip && handle}
                  <Tool label={rich("copyPart", { label })} onClick={() => onCopy(block.id)}><Copy aria-hidden="true" /></Tool>
                  <Tool label={t("remove", { label })} onClick={() => onRemove(block.id)}><Trash2 aria-hidden="true" className="text-destructive" /></Tool>
                  {isArticle && <Tool label={rich("addBelow")} onClick={onAdd}><Plus aria-hidden="true" /></Tool>}
                  <Button type="button" className="min-h-11 rounded-full px-4" aria-label={rich("editPart", { label })} onClick={(event) => { event.stopPropagation(); onOpenPart(block.id); }} data-edit-part=""><Pencil aria-hidden="true" />{rich("edit")}</Button>
                </div>}
              </div>
              <div className="flex justify-center py-1"><button type="button" aria-label={rich("addBelow")} onClick={(event) => { event.stopPropagation(); onAdd(); }} data-add-below="" className="grid size-11 place-items-center rounded-full bg-popover text-[var(--hv-blue)] shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Plus aria-hidden="true" className="size-5" /></button></div>
            </>}</>}
        </Part>; })}
    </ol>
    </SortableContext></DndContext>
    {!isArticle && <table role="presentation" width="100%" cellPadding={0} cellSpacing={0}><tbody dangerouslySetInnerHTML={{ __html: read.footer }} onClick={(event) => event.preventDefault()} /></table>}
  </div>;
}

function Tool({ label, onClick, pressed, disabled, children }: { label: string; onClick: () => void; pressed?: boolean; disabled?: boolean; children: ReactNode }) {
  // Pointer down must not take the cursor out of the text the button acts on.
  return <Button type="button" variant="ghost" size="icon" aria-label={label} aria-pressed={pressed} disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); onClick(); }}
    className={cn("size-11 rounded-full", pressed && "bg-accent")}>{children}</Button>;
}

function TextTools({ editor, labels, onLinking, rich = false }: {
  editor: Editor | null;
  /** The address box is open: these tools stay. */
  onLinking: (open: boolean) => void;
  rich?: boolean;
  labels: { bold: string; italic: string; link: string; address: string; add: string; unlink: string; h2?: string; h3?: string; bullet?: string; quote?: string };
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => e ? {
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      link: e.isActive("link"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bullet: e.isActive("bulletList"),
      quote: e.isActive("blockquote"),
    } : null,
  });
  const [open, setOpened] = useState(false), [href, setHref] = useState("");
  const setOpen = (next: boolean) => { setOpened(next); onLinking(next); };
  const chain = () => editor!.chain().focus();
  function apply() {
    const safe = safeHref(href.trim()) ?? safeHref(`https://${href.trim()}`);
    if (safe && editor) chain().extendMarkRange("link").setLink({ href: safe }).run();
    setOpen(false); setHref("");
  }
  return <>
    {rich && labels.h2 && labels.h3 && labels.bullet && labels.quote && <>
      <Tool label={labels.h2} pressed={Boolean(state?.h2)} onClick={() => editor && chain().toggleHeading({ level: 2 }).run()}><Heading2 aria-hidden="true" /></Tool>
      <Tool label={labels.h3} pressed={Boolean(state?.h3)} onClick={() => editor && chain().toggleHeading({ level: 3 }).run()}><Heading3 aria-hidden="true" /></Tool>
      <Tool label={labels.bullet} pressed={Boolean(state?.bullet)} onClick={() => editor && chain().toggleBulletList().run()}><List aria-hidden="true" /></Tool>
      <Tool label={labels.quote} pressed={Boolean(state?.quote)} onClick={() => editor && chain().toggleBlockquote().run()}><Quote aria-hidden="true" /></Tool>
    </>}
    <Tool label={labels.bold} pressed={Boolean(state?.bold)} onClick={() => editor && chain().toggleBold().run()}><Bold aria-hidden="true" /></Tool>
    <Tool label={labels.italic} pressed={Boolean(state?.italic)} onClick={() => editor && chain().toggleItalic().run()}><Italic aria-hidden="true" /></Tool>
    {state?.link ? <Tool label={labels.unlink} pressed onClick={() => chain().unsetLink().run()}><LinkIcon aria-hidden="true" /></Tool>
      : <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label={labels.link} onMouseDown={(event) => event.preventDefault()} className="size-11 rounded-full"><LinkIcon aria-hidden="true" /></Button></PopoverTrigger>
        <PopoverContent className="w-72 space-y-2">
          <Input className="min-h-11" value={href} aria-label={labels.address} placeholder={labels.address} onChange={(event) => setHref(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); apply(); } }} />
          <Button type="button" className="min-h-11 w-full" disabled={!href.trim()} onClick={apply}>{labels.add}</Button>
        </PopoverContent></Popover>}
  </>;
}
