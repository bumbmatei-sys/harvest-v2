/** Harvest-owned: the email as its readers see it, edited in place (approved drawing, docs/design/reference/newsletter/). Tapping a part outlines it and
 *  shows the one small toolbar. The sent HTML is made by `renderEmail` alone and is not touched by anything here. */
"use client";
import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Bold, GripVertical, ImagePlus, Italic, Link as LinkIcon, Trash2, Type } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { publicFilePath } from "@/lib/files";
import { defaultBrand, fontStacks, httpsUrl, radiusPx, type EmailBlock, type EmailDocument } from "@/lib/email/blocks";
import { heroPanel, onColor, readable, tint } from "@/lib/email/render";
import { emailColors } from "@/lib/email/email-theme-registry";
import { safeHref, type RichDoc } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

const InlineText = dynamic(() => import("@/components/newsletter/editor/inline-text"), { ssr: false });

export const COVER = "cover";
const Merge = createContext<(value: string) => string>((value) => value);
type TagNames = Record<"firstName" | "ministryName", string>;
const Tags = createContext<TagNames>({ firstName: "firstName", ministryName: "ministryName" });
const named = (value: string, names: TagNames) => value.replace(/\{\{(firstName|ministryName)\}\}/g, (_, key: keyof TagNames) => `[${names[key]}]`);
const coded = (value: string, names: TagNames) => (Object.keys(names) as (keyof TagNames)[]).reduce((text, key) => text.split(`[${names[key]}]`).join(`{{${key}}}`), value);
/** The same text with `{{…}}` filled in, for a part that is only being read. */
function merged(doc: RichDoc, merge: (value: string) => string): RichDoc {
  return JSON.parse(JSON.stringify(doc), (key, value) => key === "text" && typeof value === "string" ? merge(value) : value) as RichDoc;
}
const greetingOnly = (doc: RichDoc) => doc.content.length === 2 && doc.content.every((node, i) => node.type === "paragraph" && !!node.content?.length === (i === 0));
type Patch = (id: string, patch: Record<string, unknown>, key?: string) => void;

/** One line or a few, typed straight into the email; the box grows with what is typed. */
function Field({ value, onChange, label, className, max }: { value: string; onChange: (value: string) => void; label: string; className?: string; max: number }) {
  // Away from the cursor it reads as the reader gets it; while typing, a merge tag shows as its name in brackets, never as code.
  const [editing, setEditing] = useState(false), merge = useContext(Merge), names = useContext(Tags);
  return <textarea rows={1} aria-label={label} placeholder={label} maxLength={max} value={editing ? named(value, names) : merge(value)} onChange={(event) => onChange(coded(event.target.value, names))}
    onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
    onKeyDown={(event) => {
      // Backspace right after a name takes the whole tag.
      const box = event.currentTarget, before = box.value.slice(0, box.selectionStart), token = Object.values(names).map((name) => `[${name}]`).find((name) => before.endsWith(name));
      if (event.key === "Backspace" && token && box.selectionStart === box.selectionEnd) { event.preventDefault(); onChange(coded(before.slice(0, -token.length) + box.value.slice(box.selectionStart), names)); }
    }}
    className={cn("block min-h-6 w-full min-w-16 resize-none overflow-hidden border-0 bg-transparent p-0 text-inherit outline-none [field-sizing:content] placeholder:text-current placeholder:opacity-40 focus-visible:ring-0", className)} />;
}

function Picture({ tenantId, url, fileId, alt, empty, onTap, className }: { tenantId: string; url: string; fileId?: string; alt: string; empty: string; onTap: () => void; className?: string }) {
  const src = fileId ? publicFilePath(tenantId, fileId) : httpsUrl(url);
  return <button type="button" onClick={onTap} data-canvas-picture="" className={cn("block w-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", !src && "grid min-h-32 place-items-center text-sm", className)} style={src ? undefined : { background: tint(emailColors.ink, 0.94), color: emailColors.muted }}>
    {/* eslint-disable-next-line @next/next/no-img-element -- the email's own picture, shown as the reader gets it */}
    {src ? <img src={src} alt={alt} className="block h-auto w-full" /> : empty}</button>;
}

/** One part in the list, which can be dragged by the grip in its toolbar. */
function Part({ id, gripLabel, hold, chosen, children, className, ...props }: Omit<React.ComponentProps<"li">, "children" | "id"> & { id: string; gripLabel: string; /** The whole part is the handle, after a long press. */ hold: boolean; chosen: boolean; children: (grip: ReactNode, below: boolean) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  // Computer: no room above the first part of the email (the card cuts off what stands over it), right under the screen's header, or where the
  // tools would cover the button that ends the part before. A phone (the part itself is the handle) docks them at the bottom instead.
  const [below, setBelow] = useState(false), node = useRef<HTMLLIElement | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const part = node.current;
      if (!part) return;
      const top = part.getBoundingClientRect().top, button = part.previousElementSibling?.querySelector("[data-email-button]");
      setBelow(part.offsetTop < 56 || top < 140 || Boolean(button && top - button.getBoundingClientRect().bottom < 56));
    };
    if (!chosen) return;
    place();
    // Again once a new part has been brought into view.
    const later = setTimeout(place, 800);
    return () => clearTimeout(later);
  }, [chosen]);
  const ref = useCallback((element: HTMLLIElement | null) => { node.current = element; setNodeRef(element); }, [setNodeRef]);
  const grip = <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={gripLabel}
    className="grid size-11 touch-none place-items-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>;
  return <li ref={ref} style={{ transform: CSS.Translate.toString(transform), transition }} data-block={id} className={cn(className, isDragging && "z-20 opacity-80")} {...(hold ? { onTouchStart: listeners?.onTouchStart as React.TouchEventHandler<HTMLLIElement> } : {})} {...props}>{children(grip, below)}</li>;
}

/** How much of the bottom of the screen the on-screen keyboard covers. */
function useKeyboardHeight(active: boolean) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!active || !view) return;
    const measure = () => setHeight(Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop)));
    view.addEventListener("resize", measure); view.addEventListener("scroll", measure);
    measure();
    return () => { view.removeEventListener("resize", measure); view.removeEventListener("scroll", measure); };
  }, [active]);
  return height;
}

export function EmailCanvas({ tenantId, doc, firstName, ministryName, selected, onSelect, onPatch, onRemove, onOpenPart, onPicture, onReorder, disabled, grip, toolsHidden }: {
  tenantId: string; doc: EmailDocument; firstName: string; ministryName: string; selected: string | null; onSelect: (id: string | null) => void; onPatch: Patch;
  onRemove: (id: string) => void; /** Dragging by the grip. */ onReorder: (from: number, to: number) => void; /** The "T" button: every field of the part, moving and copying. */ onOpenPart: (id: string) => void; onPicture: (id: string) => void;
  disabled?: boolean; /** A pop-up is open over the email. */ toolsHidden?: boolean; /** Computer only: the drag handle for the chosen part. */ grip?: boolean;
}) {
  const docked = !grip, keyboard = useKeyboardHeight(docked);
  const t = useTranslations("NewsletterCampaigns.canvas"), types = useTranslations("NewsletterCampaigns.blocks"), rich = useTranslations("NewsletterCampaigns.fields"), rt = useTranslations("RichText");
  const [editor, setEditor] = useState<Editor | null>(null);
  const insert = useTranslations("NewsletterCampaigns.editor"), names = useMemo(() => ({ firstName: insert("firstName"), ministryName: insert("ministryName") }), [insert]);
  const keepEditor = useCallback((next: Editor | null) => setEditor(next), []);
  const brand = { ...defaultBrand, ...doc.brand };
  // An arrow key scrolls at once: with a gliding page, letting go before it has settled would leave the part where it was.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, scrollBehavior: "auto" }));
  const ids = doc.blocks.map((block) => block.id);
  const dragEnd = ({ active, over }: DragEndEvent) => { if (over && active.id !== over.id) onReorder(ids.indexOf(String(active.id)), ids.indexOf(String(over.id))); };
  const merge = useCallback((value: string) => value.replace(/\{\{(firstName|ministryName)\}\}/g, (_, key) => key === "firstName" ? firstName : ministryName), [firstName, ministryName]);
  const primary = /^#[0-9a-f]{6}$/i.test(brand.primary) ? brand.primary : emailColors.defaultPrimary;
  const accent = /^#[0-9a-f]{6}$/i.test(brand.accent) ? brand.accent : emailColors.defaultAccent;
  const quiet = { color: emailColors.muted };
  const button = (label: string, key: string, id: string, centered = false, panel?: ReturnType<typeof heroPanel>) => <div className={cn("mt-2 mb-4", centered && "flex justify-center")}>
    <span data-email-button="" className="inline-block min-w-40 border-2 px-6 py-3 text-center text-base font-semibold" style={{ borderColor: panel?.button ?? primary, borderRadius: radiusPx[brand.buttonRadius],
      background: panel ? panel.button : brand.buttonStyle === "solid" ? primary : "transparent", color: panel ? panel.buttonInk : brand.buttonStyle === "solid" ? onColor(primary) : readable(primary, emailColors.white) }}>
      <Field label={rich("buttonLabel")} max={60} value={label} onChange={(value) => onPatch(id, { [key]: value }, `${id}-${key}`)} className="text-center [field-sizing:content]" /></span></div>;

  function body(block: EmailBlock): ReactNode {
    const set = (key: string) => (value: string) => onPatch(block.id, { [key]: value }, `${block.id}-${key}`);
    const field = (key: string, label: string, max: number, className?: string) => <Field label={label} max={max} value={String((block as unknown as Record<string, unknown>)[key] ?? "")} onChange={set(key)} className={className} />;
    switch (block.type) {
      case "header": return <div className={cn("flex items-center gap-3 pb-1", block.align === "center" && "justify-center")}>
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold" style={{ background: primary, color: onColor(primary) }}>{ministryName.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase()}</span>
        {field("title", ministryName, 120, "max-w-80 font-semibold")}</div>;
      case "hero": {
        const words = <>{field("heading", rich("heading"), 160, "mb-2 text-[26px] leading-8 font-bold tracking-tight")}{field("text", rich("text"), 600, "mb-2 leading-7")}</>;
        if (block.fileId || httpsUrl(block.imageUrl)) return <div>
          <Picture tenantId={tenantId} url={block.imageUrl} fileId={block.fileId} alt={block.alt} empty={t("addPicture")} onTap={() => onPicture(block.id)} className="mb-4" />{words}{button(block.buttonLabel, "buttonLabel", block.id)}</div>;
        const panel = heroPanel(primary, accent);
        return <div className="relative rounded-lg px-5 pt-8 pb-2" style={{ background: panel.background, color: panel.ink }} data-hero-panel="">
          <button type="button" onClick={() => onPicture(block.id)} data-canvas-picture="" aria-label={t("addPicture")} className="absolute end-1 top-1 grid size-11 place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><ImagePlus aria-hidden="true" className="size-5" /></button>
          <div aria-hidden="true" className="mb-5 h-[3px] w-11" style={{ background: panel.accent }} />{words}{button(block.buttonLabel, "buttonLabel", block.id, false, panel)}</div>;
      }
      case "text": return <div className="relative">
        {/* A hint on the screen only: it is never stored or sent. */}
        {!block.doc.content.some((node) => "content" in node && node.content?.length) && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0" style={quiet} data-text-hint="">{t("writeHere")}</span>}
        {selected === block.id && !disabled
          ? <InlineText names={names} value={block.doc} label={rich("richText")} onEditor={keepEditor} onChange={(next) => onPatch(block.id, { doc: next }, `${block.id}-doc`)} />
          : <div className="relative min-h-6"><RichTextView doc={merged(block.doc, merge)} />
            {/* A new newsletter's greeting with nothing under it yet: the hint shows where to write. */}
            {!disabled && greetingOnly(block.doc) && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 text-[15px] leading-relaxed" style={quiet} data-news-hint="">{t("writeNews")}</span>}</div>}
      </div>;
      case "imageText": return <div className={cn("flex flex-col gap-4 sm:flex-row", block.side === "right" && "sm:flex-row-reverse")}>
        <Picture tenantId={tenantId} url={block.imageUrl} fileId={block.fileId} alt={block.alt} empty={t("addPicture")} onTap={() => onPicture(block.id)} className="sm:w-2/5" />
        <div className="min-w-0 flex-1">{field("heading", rich("heading"), 160, "mb-2 text-lg font-bold")}{field("text", rich("text"), 800, "leading-7")}</div></div>;
      case "columns": return <div className="grid gap-4 sm:grid-cols-2">
        <div>{field("leftHeading", rich("leftHeading"), 100, "mb-2 text-lg font-bold")}{field("leftText", rich("leftText"), 500, "text-[15px] leading-6")}</div>
        <div>{field("rightHeading", rich("rightHeading"), 100, "mb-2 text-lg font-bold")}{field("rightText", rich("rightText"), 500, "text-[15px] leading-6")}</div></div>;
      case "quote": return <div className="rounded-xl p-5" style={{ background: tint(accent, 0.86) }}>{field("text", rich("text"), 600, "text-xl leading-8 italic")}{field("cite", rich("cite"), 120, "mt-2 text-xs tracking-wide uppercase")}</div>;
      case "event": return <div className="rounded-2xl p-4" style={{ background: tint(primary, 0.9) }}>{field("title", rich("title"), 160, "font-semibold")}
        <div className="my-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">{field("date", rich("date"), 60, "w-auto")}{field("time", rich("time"), 60, "w-auto")}</div>
        {field("location", rich("location"), 160, "text-sm")}{button(block.buttonLabel, "buttonLabel", block.id)}</div>;
      case "giving": return <div className="rounded-xl p-6 text-center" style={{ background: tint(primary, 0.9) }}>{field("heading", rich("heading"), 160, "mb-2 text-center text-2xl font-semibold")}{field("text", rich("text"), 500, "mb-2 text-center leading-7")}{button(block.buttonLabel, "buttonLabel", block.id, true)}</div>;
      case "video": return <div><Picture tenantId={tenantId} url={block.thumbnailUrl} fileId={block.fileId} alt={block.alt} empty={t("addPicture")} onTap={() => onPicture(block.id)} />{field("caption", rich("caption"), 200, "mt-2 text-sm")}</div>;
      case "image": return <Picture tenantId={tenantId} url={block.imageUrl} fileId={block.fileId} alt={block.alt} empty={t("addPicture")} onTap={() => onPicture(block.id)} />;
      case "social": return <button type="button" onClick={() => onOpenPart(block.id)} className="flex min-h-11 w-full flex-wrap justify-center gap-4 text-sm font-semibold underline">{block.links.map((link, index) => <span key={index}>{link.label || rich("addLink")}</span>)}</button>;
      case "divider": return <hr className="my-2" style={{ borderColor: tint(emailColors.ink, 0.88) }} />;
      case "spacer": return <div className={cn(block.size === "small" ? "h-3" : block.size === "large" ? "h-12" : "h-7")} />;
      case "footer": return <div className="text-sm" style={quiet}>{field("note", rich("note"), 300, "text-center whitespace-pre-line")}</div>;
    }
  }

  return <Tags value={names}><Merge value={merge}><div data-email-canvas="" className="relative overflow-hidden rounded-[20px] shadow-soft" style={{ fontFamily: fontStacks[brand.font], background: emailColors.white, color: emailColors.ink }} inert={disabled || undefined}>
    {doc.cover ? <div onPointerDown={() => onSelect(COVER)}><Picture tenantId={tenantId} url={doc.cover.imageUrl} fileId={doc.cover.fileId} alt={doc.cover.alt} empty={t("addCover")} onTap={() => onPicture(COVER)} /></div>
      : !disabled && <button type="button" onClick={() => onPicture(COVER)} data-add-cover="" className="flex min-h-11 w-full items-center justify-center gap-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" style={{ background: tint(emailColors.ink, 0.96), color: emailColors.muted }}>
        <ImagePlus aria-hidden="true" className="size-4" />{t("addCover")}</button>}
    <DndContext id="email-parts" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}><SortableContext items={ids} strategy={verticalListSortingStrategy}>
    <ol aria-label={t("parts", { count: doc.blocks.length })} className="flex flex-col gap-1 p-3 sm:p-4">
      {doc.blocks.map((block) => { const chosen = selected === block.id;
        return <Part key={block.id} id={block.id} hold={!grip && !disabled} chosen={chosen} gripLabel={t("drag", { label: types(block.type) })} data-block-type={block.type} data-chosen={chosen || undefined} aria-label={types(block.type)}
          onFocusCapture={() => onSelect(block.id)} onClick={() => onSelect(block.id)}
          className={cn("relative rounded-xl border-2 border-transparent px-2 py-1.5", chosen && "border-[var(--hv-blue)]")}>
          {(handle, below) => <>{chosen && !disabled && !toolsHidden && <div role="toolbar" aria-label={t("toolbar", { label: types(block.type) })} data-canvas-toolbar=""
            style={docked ? { bottom: keyboard ? keyboard + 8 : "calc(88px + env(safe-area-inset-bottom))" } : undefined}
            className={cn("left-1/2 z-10 flex -translate-x-1/2 items-center rounded-2xl bg-foreground p-1 text-background shadow-lg", docked ? "fixed" : cn("absolute", below ? "top-full mt-1" : "bottom-full mb-1"))}>
            {block.type === "text" && <TextTools editor={editor} labels={{ bold: rt("bold"), italic: rt("italic"), link: rt("link"), address: rt("linkAddress"), add: rt("addLink"), unlink: rt("unlink") }} />}
            <Tool label={t("options", { label: types(block.type) })} onClick={() => onOpenPart(block.id)}><Type aria-hidden="true" /></Tool>
            {grip && handle}
            <Tool label={t("remove", { label: types(block.type) })} onClick={() => onRemove(block.id)}><Trash2 aria-hidden="true" /></Tool>
          </div>}
          {body(block)}</>}
        </Part>; })}
    </ol>
    </SortableContext></DndContext>
    <div className="border-t px-6 py-4 text-center text-xs" style={{ color: emailColors.muted, borderColor: tint(emailColors.ink, 0.88) }}>
      <p className="whitespace-pre-line">{brand.address.trim() || t("noAddress")}</p><p className="underline">{t("unsubscribe")}</p></div>
  </div></Merge></Tags>;
}

function Tool({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: ReactNode }) {
  // Pointer down must not take the cursor out of the text the button acts on.
  return <Button type="button" variant="ghost" size="icon" aria-label={label} aria-pressed={pressed} onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); onClick(); }}
    className={cn("size-11 text-background hover:bg-background/10 hover:text-background", pressed && "bg-background/20")}>{children}</Button>;
}

function TextTools({ editor, labels }: { editor: Editor | null; labels: { bold: string; italic: string; link: string; address: string; add: string; unlink: string } }) {
  const state = useEditorState({ editor, selector: ({ editor: e }) => e ? { bold: e.isActive("bold"), italic: e.isActive("italic"), link: e.isActive("link") } : null });
  const [open, setOpen] = useState(false), [href, setHref] = useState("");
  const chain = () => editor!.chain().focus();
  function apply() {
    const safe = safeHref(href.trim()) ?? safeHref(`https://${href.trim()}`);
    if (safe && editor) chain().extendMarkRange("link").setLink({ href: safe }).run();
    setOpen(false); setHref("");
  }
  return <>
    <Tool label={labels.bold} pressed={Boolean(state?.bold)} onClick={() => editor && chain().toggleBold().run()}><Bold aria-hidden="true" /></Tool>
    <Tool label={labels.italic} pressed={Boolean(state?.italic)} onClick={() => editor && chain().toggleItalic().run()}><Italic aria-hidden="true" /></Tool>
    {state?.link ? <Tool label={labels.unlink} pressed onClick={() => chain().unsetLink().run()}><LinkIcon aria-hidden="true" /></Tool>
      : <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label={labels.link} className="size-11 text-background hover:bg-background/10 hover:text-background"><LinkIcon aria-hidden="true" /></Button></PopoverTrigger>
        <PopoverContent className="w-72 space-y-2">
          <Input className="min-h-11" value={href} aria-label={labels.address} placeholder={labels.address} onChange={(event) => setHref(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); apply(); } }} />
          <Button type="button" className="min-h-11 w-full" disabled={!href.trim()} onClick={apply}>{labels.add}</Button>
        </PopoverContent></Popover>}
  </>;
}
