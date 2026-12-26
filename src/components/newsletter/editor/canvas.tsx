/** Harvest-owned: the email as its readers see it, edited in place (approved drawing, docs/design/reference/newsletter/). Tapping a part outlines it and
 *  shows the one small toolbar. The sent HTML is made by `renderEmail` alone and is not touched by anything here. */
"use client";
import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Bold, CalendarDays, GripVertical, ImagePlus, Italic, Link as LinkIcon, Trash2, Type } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { publicFilePath } from "@/lib/files";
import { defaultBrand, fontStacks, httpsUrl, radiusPx, type ArtId, type EmailBlock, type EmailDocument } from "@/lib/email/blocks";
import { buttonFill, deep, networkOf, onColor, readable, tint } from "@/lib/email/render";
import { emailColors } from "@/lib/email/email-theme-registry";
import { safeHref, type RichDoc } from "@/lib/rich-text";
import { rowColours, rowIconFiles } from "@/lib/email/rows";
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
  const canvasColour = /^#[0-9a-f]{6}$/i.test(brand.canvas) && brand.canvas.toLowerCase() !== emailColors.formerCanvas ? brand.canvas : emailColors.defaultCanvas;
  const primary = /^#[0-9a-f]{6}$/i.test(brand.primary) ? brand.primary : emailColors.defaultPrimary;
  const quiet = { color: emailColors.muted };
  const fill = buttonFill(primary), soft = tint(primary, 0.88);
  // The drawn button (the sent email's measures at phone width): full width, round, in the ministry's colour.
  const button = (label: string, key: string, id: string) => <div className="flex justify-center">
    <span data-email-button="" className="flex min-h-[54px] w-full items-center justify-center border-2 px-6 text-[17px] font-semibold sm:w-[260px]" style={{ borderColor: fill, borderRadius: radiusPx[brand.buttonRadius],
      background: brand.buttonStyle === "solid" ? fill : "transparent", color: brand.buttonStyle === "solid" ? onColor(fill) : readable(primary, emailColors.white) }}>
      <Field label={rich("buttonLabel")} max={60} value={label} onChange={(value) => onPatch(id, { [key]: value }, `${id}-${key}`)} className="text-center [field-sizing:content]" /></span></div>;

  function body(block: EmailBlock): ReactNode {
    const set = (key: string) => (value: string) => onPatch(block.id, { [key]: value }, `${block.id}-${key}`);
    const field = (key: string, label: string, max: number, className?: string) => <Field label={label} max={max} value={String((block as unknown as Record<string, unknown>)[key] ?? "")} onChange={set(key)} className={className} />;
    /** One field of one row of a list part. */
    const cell = (index: number, key: string, label: string, max: number, className?: string) => { const items = (block as { items: Record<string, unknown>[] }).items;
      return <Field label={label} max={max} value={String(items[index]?.[key] ?? "")} onChange={(value) => onPatch(block.id, { items: items.map((item, i) => i === index ? { ...item, [key]: value } : item) }, `${block.id}-${index}-${key}`)} className={className} />; };
    const picture = (url: string, fileId: string | undefined, art: ArtId | undefined, alt: string, className: string) => {
      const src = fileId ? publicFilePath(tenantId, fileId) : httpsUrl(url) ?? (!url && art ? `/email/${art}.jpg` : null);
      return <button type="button" onClick={() => onPicture(block.id)} data-canvas-picture="" aria-label={t("addPicture")} className={cn("block w-full overflow-hidden outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", !src && "grid place-items-center text-sm", className)} style={src ? undefined : { background: tint(emailColors.ink, 0.94), color: emailColors.muted }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the email's own picture, shown as the reader gets it */}
        {src ? <img src={src} alt={alt} className="block size-full object-cover" /> : <ImagePlus aria-hidden="true" className="size-5" />}</button>;
    };
    const card = (children: ReactNode, className?: string) => <div className={cn("overflow-hidden rounded-[22px] shadow-soft", className)} style={{ background: emailColors.white }}>{children}</div>;
    const rule = (inset: string) => <span aria-hidden="true" className={cn("absolute top-0 right-4 border-t", inset)} style={{ borderColor: emailColors.line }} />;
    const dayTile = (value: ReactNode) => <span className="flex h-[52px] w-12 shrink-0 flex-col items-center justify-center rounded-[14px] text-center text-[13px] leading-tight font-bold uppercase" style={{ background: emailColors.day, color: emailColors.white }}>{value}</span>;
    const person = (name: string, role: string, onSoft: boolean, nameKey: string, roleKey: string) => <div className="flex items-center gap-3">
      <span aria-hidden="true" className="grid size-[46px] shrink-0 place-items-center rounded-full text-[15px] font-semibold" style={{ background: onSoft ? emailColors.white : soft, color: readable(primary, onSoft ? emailColors.white : soft) }}>{merge(name).split(/\s+/).filter(Boolean).map((word) => word[0]).join("").slice(0, 2).toUpperCase()}</span>
      <span className="min-w-0 flex-1">{field(nameKey, rich("name"), 120, "text-[16.5px] leading-[21px] font-semibold")}<span className="block" style={quiet}>{field(roleKey, rich("role"), 80, "text-[14.5px] leading-5")}</span></span></div>;
    switch (block.type) {
      case "header": return <div className={cn("flex items-center gap-[11px] px-1 py-1", block.align === "center" && "justify-center")}>
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-bold" style={{ background: deep(primary), color: emailColors.white }}>{ministryName.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase()}</span>
        {field("title", ministryName, 120, "max-w-80 text-base font-semibold")}</div>;
      case "hero": {
        const open = block.style === "open", centre = block.align === "center";
        const words = <>
          {block.kicker !== undefined && <span className={cn("mb-2 block text-base font-semibold", centre && "text-center")} style={{ color: readable(primary, emailColors.white) }}>{field("kicker", rich("kicker"), 60, centre ? "text-center" : undefined)}</span>}
          {field("heading", rich("heading"), 160, cn("font-bold tracking-[-0.038em]", open ? "text-[40px] leading-[44px]" : "mb-3 text-[33px] leading-9", centre && "text-center"))}
          <span className="block" style={open ? undefined : quiet}>{field("text", rich("text"), 600, cn(open ? "pt-4 text-[21px] leading-[30px]" : "text-[17px] leading-[26px]", centre && "text-center"))}</span>
          {(block.buttonLabel || block.buttonUrl) && <div className="pt-[22px]">{button(block.buttonLabel, "buttonLabel", block.id)}</div>}</>;
        const art = picture(block.imageUrl, block.fileId, block.art, block.alt, open ? "h-[330px] rounded-[26px]" : centre ? "h-[270px]" : "h-[226px]");
        if (open) return <div>{art}<div className="px-1.5 pt-6">{words}</div></div>;
        return card(<>{art}<div className="px-[22px] pt-6 pb-[26px]" style={{ background: emailColors.white }} data-hero-panel="">{words}</div></>);
      }
      case "text": return <div className="relative px-1.5">
        {/* A hint on the screen only: it is never stored or sent. */}
        {!block.doc.content.some((node) => "content" in node && node.content?.length) && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 px-1.5" style={quiet} data-text-hint="">{t("writeHere")}</span>}
        {selected === block.id && !disabled
          ? <InlineText names={names} value={block.doc} label={rich("richText")} onEditor={keepEditor} onChange={(next) => onPatch(block.id, { doc: next }, `${block.id}-doc`)} />
          : <div className="relative min-h-6 text-[17px] leading-[26px]"><RichTextView doc={merged(block.doc, merge)} />
            {/* A new newsletter's greeting with nothing under it yet: the hint shows where to write. */}
            {!disabled && greetingOnly(block.doc) && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 text-[15px] leading-relaxed" style={quiet} data-news-hint="">{t("writeNews")}</span>}</div>}
      </div>;
      case "signoff": return <div className="px-1.5">{person(block.name, block.role, false, "name", "role")}</div>;
      case "title": return <div className="px-1 pt-3">{field("text", rich("heading"), 100, "text-[21px] leading-[27px] font-semibold tracking-[-0.025em]")}</div>;
      case "events": case "facts": case "articles": return card(<>{block.items.map((item, index) => {
        const src = item.front !== "picture" ? null : item.fileId ? publicFilePath(tenantId, item.fileId) : httpsUrl(item.imageUrl ?? "") ?? (item.art ? `/email/${item.art}.jpg` : null);
        return <div key={index} className="relative flex items-center gap-3.5 px-4 py-[13px]">{index > 0 && rule(src ? "left-[122px]" : "left-[78px]")}
          {item.front === "date" ? dayTile(cell(index, "day", rich("date"), 20, "text-center text-[13px] leading-tight font-bold uppercase"))
            : item.front === "icon" ? <span aria-hidden="true" className="grid h-[52px] w-12 shrink-0 place-items-center rounded-[14px]" style={{ background: rowColours[item.color ?? "teal"] }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- the email's own icon on its tile */}
              <img src={`/email/${rowIconFiles[item.icon ?? "check"]}`} alt="" className="size-6" /></span>
            // eslint-disable-next-line @next/next/no-img-element -- the row's own small picture, shown as the reader gets it
            : src ? <img src={src} alt={item.alt ?? ""} className="h-[76px] w-[92px] shrink-0 rounded-[14px] object-cover" /> : null}
          <span className="min-w-0 flex-1">{cell(index, "title", rich("title"), 200, "text-[16.5px] leading-[21px] font-semibold")}<span className="block" style={quiet}>{cell(index, "detail", rich("detail"), 200, "text-[14.5px] leading-5")}</span></span></div>; })}</>);
      case "event": return <div>{card(<div className="flex items-center gap-3.5 px-4 py-[13px]">
        {dayTile(<span>{/\b([12]?\d|3[01])\b/.exec(block.date)?.[1] ?? <CalendarDays aria-hidden="true" className="size-5" />}</span>)}
        <span className="min-w-0 flex-1">{field("title", rich("title"), 160, "text-[16.5px] leading-[21px] font-semibold")}<span className="flex flex-wrap gap-x-2 text-[14.5px] leading-5" style={quiet}>{field("date", rich("date"), 60, "w-auto")}{field("time", rich("time"), 60, "w-auto")}{field("location", rich("location"), 160, "w-auto")}</span></span></div>)}
        {(block.buttonLabel || block.buttonUrl) && <div className="pt-3.5">{button(block.buttonLabel, "buttonLabel", block.id)}</div>}</div>;
      case "verse": {
        const own = block.fileId || block.imageUrl;
        return <div>{own ? picture(block.imageUrl, block.fileId, undefined, block.alt, "mb-2 h-[226px] rounded-[22px]") : null}
          <div className="relative flex min-h-[340px] flex-col justify-between rounded-[22px] bg-cover bg-center px-[26px] py-[30px]" style={{ backgroundColor: emailColors.verse, backgroundImage: own ? undefined : `url(/email/${block.art ?? "verse"}.jpg)`, color: emailColors.white }}>
            {field("text", rich("text"), 200, "text-[35px] leading-[39px] font-semibold tracking-[-0.035em]")}{field("reference", rich("cite"), 80, "text-[15.5px] font-medium")}
            {!own && <button type="button" onClick={() => onPicture(block.id)} data-canvas-picture="" aria-label={t("addPicture")} className="absolute end-1 bottom-1 grid size-11 place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><ImagePlus aria-hidden="true" className="size-5" /></button>}</div></div>;
      }
      case "imageText": return card(<div className="flex items-center gap-3.5 px-4 py-[13px]">{picture(block.imageUrl, block.fileId, undefined, block.alt, "h-[76px] !w-[92px] shrink-0 rounded-[14px]")}
        <span className="min-w-0 flex-1">{field("heading", rich("heading"), 160, "text-[16.5px] leading-[21px] font-semibold")}<span className="block" style={quiet}>{field("text", rich("text"), 800, "text-[14.5px] leading-5")}</span></span></div>);
      case "columns": return <div className="flex flex-col gap-3 px-1">
        <div>{field("leftHeading", rich("leftHeading"), 100, "mb-2 text-[21px] leading-[27px] font-semibold")}{field("leftText", rich("leftText"), 500, "text-[17px] leading-[26px]")}</div>
        <div>{field("rightHeading", rich("rightHeading"), 100, "mb-2 text-[21px] leading-[27px] font-semibold")}{field("rightText", rich("rightText"), 500, "text-[17px] leading-[26px]")}</div></div>;
      case "quote": return <div className="rounded-[22px] px-[22px] pt-[26px] pb-[22px]" style={{ background: soft }}>{field("text", rich("text"), 600, "mb-[18px] text-[23px] leading-[30px] font-medium tracking-[-0.022em]")}
        {block.role ? person(block.cite, block.role, true, "cite", "role") : <span className="block" style={quiet}>{field("cite", rich("cite"), 120, "text-[15px]")}</span>}</div>;
      case "giving": {
        const goal = Number((block.goal ?? "").replace(/[^\d.]/g, "")) || 0, share = goal ? Math.min(100, Math.round((Number((block.raised ?? "").replace(/[^\d.]/g, "")) || 0) / goal * 100)) : 0;
        return card(<div className="px-[22px] pt-6 pb-[26px]">{field("heading", rich("heading"), 160, "text-[21px] leading-[27px] font-bold tracking-[-0.025em]")}
          {block.text && <span className="mt-2.5 block" style={quiet}>{field("text", rich("text"), 500, "text-[17px] leading-[26px]")}</span>}
          {(block.goal ?? "") !== "" || (block.raised ?? "") !== "" ? <><div className="mt-4 mb-2.5 h-[9px] overflow-hidden rounded-full" style={{ background: emailColors.line }}><div className="h-full rounded-full" style={{ width: `${share}%`, background: fill }} /></div>
            <div className="mb-[18px] flex flex-wrap items-baseline gap-1 text-base" style={quiet}>{field("raised", rich("raised"), 20, "w-auto font-semibold")}<span>{t("of")}</span>{field("goal", rich("goal"), 20, "w-auto")}</div></> : <div className="h-4" />}
          {button(block.buttonLabel, "buttonLabel", block.id)}</div>);
      }
      case "photos": return <div className="grid grid-cols-2 gap-2">{block.items.map((item, index) => <div key={index} className={cn("relative", index === 0 && "col-span-2")}>
        {picture(item.imageUrl, item.fileId, item.art, item.alt, index === 0 ? "h-[210px] rounded-[20px]" : "h-[140px] rounded-2xl")}
        {index === block.items.length - 1 && index > 0 && block.more.trim() && <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl text-2xl font-semibold" style={{ background: emailColors.dim, color: emailColors.white }}>{block.more}</span>}</div>)}</div>;
      case "prayer": return card(<>{block.items.map((item, index) => <div key={index} className="relative px-[18px] py-[15px]">{index > 0 && rule("left-[18px] !right-[18px]")}
        {cell(index, "title", rich("text"), 200, "text-[16.5px] leading-6")}</div>)}</>);
      case "button": return button(block.label, "label", block.id);
      case "video": return <div><Picture tenantId={tenantId} url={block.thumbnailUrl} fileId={block.fileId} alt={block.alt} empty={t("addPicture")} onTap={() => onPicture(block.id)} className="overflow-hidden rounded-[22px]" />{field("caption", rich("caption"), 200, "mt-2 px-1.5 text-sm")}</div>;
      case "image": return <Picture tenantId={tenantId} url={block.imageUrl} fileId={block.fileId} alt={block.alt} empty={t("addPicture")} onTap={() => onPicture(block.id)} className="overflow-hidden rounded-[22px]" />;
      case "social": return <button type="button" onClick={() => onOpenPart(block.id)} className="flex min-h-11 w-full flex-wrap justify-center gap-2.5 pt-3">{block.links.map((link, index) => <span key={index} className="grid size-11 place-items-center overflow-hidden rounded-full shadow-soft">
        {/* eslint-disable-next-line @next/next/no-img-element -- the email's own network icon */}
        <img src={`/email/social-${link.url && httpsUrl(link.url) ? networkOf(httpsUrl(link.url)!) : ["instagram", "youtube", "facebook"].find((name) => link.label.toLowerCase() === name) ?? "web"}.png`} alt={link.label || rich("addLink")} className="size-11" /></span>)}</button>;
      case "divider": return <hr className="my-2" style={{ borderColor: emailColors.line }} />;
      case "spacer": return <div className={cn(block.size === "small" ? "h-3" : block.size === "large" ? "h-12" : "h-7")} />;
      case "footer": return <div className="px-1.5 text-[17px] leading-[26px]">{field("note", rich("note"), 300, "whitespace-pre-line")}</div>;
    }
  }

  return <Tags value={names}><Merge value={merge}><div data-email-canvas="" className="relative overflow-hidden rounded-[20px] shadow-soft" style={{ fontFamily: fontStacks[brand.font], background: canvasColour, color: emailColors.ink }} inert={disabled || undefined}>
    {doc.cover ? <div onPointerDown={() => onSelect(COVER)}><Picture tenantId={tenantId} url={doc.cover.imageUrl} fileId={doc.cover.fileId} alt={doc.cover.alt} empty={t("addCover")} onTap={() => onPicture(COVER)} /></div>
      : !disabled && <button type="button" onClick={() => onPicture(COVER)} data-add-cover="" className="flex min-h-11 w-full items-center justify-center gap-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" style={{ background: tint(emailColors.ink, 0.96), color: emailColors.muted }}>
        <ImagePlus aria-hidden="true" className="size-4" />{t("addCover")}</button>}
    <DndContext id="email-parts" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}><SortableContext items={ids} strategy={verticalListSortingStrategy}>
    <ol aria-label={t("parts", { count: doc.blocks.length })} className="flex flex-col gap-1 p-2 sm:p-4">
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
