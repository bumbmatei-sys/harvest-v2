/** Harvest-owned: the phone page builder (founder, 23 Dec 2026; docs/design/page-builder.md). No kit code; composed from the shared PhoneSheetContent, round header buttons, colour tiles, the image slot and the installed shadcn parts. Notes in docs/ui-sources.md. */
"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { DndContext, closestCenter, type DndContextProps, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowLeft, ArrowUp, ChevronRight, Ellipsis, Eye, EyeOff, GripVertical, Plus, Search, Trash2, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

export type BuilderBlock = { id: string; label: string; summary: string; hidden: boolean; problem: boolean; icon: LucideIcon; tone: PhoneTone };
export type BuilderAddOption = { key: string; group: string; name: string; icon: LucideIcon; tone: PhoneTone; /** Why it cannot be added now. */ disabled?: string; /** Adds the block and returns its id. */ add: () => string };
export type BuilderSection = { id: string; title: string; meta?: string; icon: LucideIcon; tone: PhoneTone; body: ReactNode };

/** One row of Content: its tile, name, a line of what is inside, a handle to drag and a menu that does the same without dragging. */
function BlockRow({ block, index, count, onOpen, onMenu }: { block: BuilderBlock; index: number; count: number; onOpen: () => void; onMenu: () => void }) {
  const t = useTranslations("LinkInBio");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-builder-block={block.id} data-hidden={block.hidden || undefined}
    className={cn("flex min-h-14 items-center gap-1 border-b border-[var(--hv-row-line)] bg-card last:border-b-0 motion-safe:transition-colors data-[new]:bg-selected", isDragging && "relative z-10 shadow-lg")}>
    <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("links.drag", { label: block.label })}
      className="flex size-11 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
    <button type="button" onClick={onOpen} data-builder-open="" className={cn("flex min-h-14 min-w-0 flex-1 items-center gap-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", block.hidden && "opacity-55")}>
      <AppTile app={{ icon: block.icon, tone: block.tone }} className="size-8" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{block.label}</span>
        <span className={cn("block truncate text-xs", block.problem ? "text-[color-mix(in_srgb,var(--hv-tile-gold)_55%,var(--foreground))]" : "text-muted-foreground")}>{block.problem ? t("builder.needsAttention") : block.hidden ? t("blocks.hiddenBadge") : block.summary}</span>
      </span>
    </button>
    <button type="button" aria-label={t("builder.more", { label: block.label })} data-position={`${index + 1}/${count}`} onClick={onMenu}
      className="flex size-11 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Ellipsis aria-hidden="true" className="size-5" /></button>
  </li>;
}

export function PageBuilderPhone({ title, status, savedNote, backHref, menu, onPreview, header, alerts, blocks, sensors, onDragEnd, fields, onMove, onToggle, onRemove, addOptions, full, suggested, sections, publish, onClosed }: {
  title: string; status: ReactNode; /** "Saved", "Saving…" or nothing. */ savedNote: string; backHref: string; menu: ReactNode; onPreview: () => void;
  /** The page's own header as it will look: cover, photo, name and description; `open` shows one of the sections' drawers. */ header: (open: (id: string) => void) => ReactNode; alerts: ReactNode;
  blocks: BuilderBlock[]; sensors: DndContextProps["sensors"]; onDragEnd: (event: DragEndEvent) => void; /** The fields of one block, for its drawer. */ fields: (id: string) => ReactNode;
  onMove: (id: string, by: number) => void; onToggle: (id: string) => void; onRemove: (id: string) => void;
  addOptions: BuilderAddOption[]; full: boolean; /** Suggested sections not on the page yet, each with its own Add. */ suggested: BuilderAddOption[];
  sections: BuilderSection[]; /** A block drawer was closed. */ onClosed: (id: string) => void; publish: { label: string; disabled: boolean; body: ReactNode; open: boolean; onOpenChange: (open: boolean) => void };
}) {
  const t = useTranslations("LinkInBio"), app = useTranslations("ComponentsAppShell");
  const [editing, setEditing] = useState<string | null>(null), [menuFor, setMenuFor] = useState<string | null>(null), [adding, setAdding] = useState(false);
  const [section, setSection] = useState<string | null>(null), [query, setQuery] = useState("");
  const current = blocks.find((block) => block.id === editing), chosen = blocks.find((block) => block.id === menuFor), panel = sections.find((item) => item.id === section);
  const position = blocks.findIndex((block) => block.id === menuFor);
  const needle = query.trim().toLowerCase(), found = addOptions.filter((option) => !needle || option.name.toLowerCase().includes(needle));
  const groups = [...new Set(found.map((option) => option.group))];
  function add(option: BuilderAddOption) {
    const id = option.add();
    setAdding(false); setQuery(""); setEditing(id);
  }
  /** After its drawer closes a new block is scrolled to and shown for a moment. */
  function closeBlock() {
    const id = editing;
    setEditing(null);
    if (id) onClosed(id);
    requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`[data-builder-block="${id}"]`);
      if (!row) return;
      row.scrollIntoView({ block: "nearest" });
      row.setAttribute("data-new", "");
      setTimeout(() => row.removeAttribute("data-new"), 1500);
    });
  }
  const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";

  return <div className="flex min-w-0 flex-col gap-4 pb-28" data-page-builder="">
    <header className="sticky top-0 z-20 -mx-4 flex items-center gap-2 bg-background px-3 pt-3 pb-2">
      <PhoneRoundButton asChild label={t("builder.back")}><Link href={backHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Link></PhoneRoundButton>
      <div className="min-w-0 flex-1">
        {/* The list shell hides every h1 on a phone, so the title people see sits beside the one screen readers read. */}
        <h1 className="sr-only">{title}</h1>
        <div aria-hidden="true" data-builder-title="" className="truncate text-lg leading-tight font-semibold">{title}</div>
        <p data-phone-keep="" className="flex items-center gap-2 text-xs text-muted-foreground">{status}<span role="status">{savedNote}</span></p>
      </div>
      <PhoneRoundButton label={t("preview")} onClick={onPreview} data-bio-preview-open=""><Eye aria-hidden="true" className="size-5" /></PhoneRoundButton>
      {menu}
    </header>
    {alerts}
    {header(setSection)}

    <section aria-labelledby="builder-content" className="flex flex-col gap-2">
      <h2 id="builder-content" className="px-1 text-xs font-medium text-muted-foreground">{t("builder.content")}</h2>
      {blocks.length > 0 && <div className={card}>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={blocks.map((block) => block.id)} strategy={verticalListSortingStrategy}>
            <ol aria-label={t("builder.content")}>{blocks.map((block, index) => <BlockRow key={block.id} block={block} index={index} count={blocks.length} onOpen={() => setEditing(block.id)} onMenu={() => setMenuFor(block.id)} />)}</ol>
          </SortableContext>
        </DndContext>
      </div>}
      {suggested.length > 0 && <ul className="overflow-hidden rounded-2xl border border-dashed" data-builder-suggested="">
        {suggested.map((option) => <li key={option.key} className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] ps-3 pe-2 last:border-b-0">
          <AppTile app={{ icon: option.icon, tone: option.tone }} className="size-8 opacity-50" />
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{option.name}</span>
          <Button type="button" variant="ghost" className="min-h-11" aria-label={t("builder.addNamed", { name: option.name })} onClick={() => add(option)}><Plus aria-hidden="true" />{t("builder.add")}</Button>
        </li>)}
      </ul>}
      <Button type="button" variant="outline" className="min-h-11 rounded-xl" disabled={full} onClick={() => setAdding(true)} data-builder-add=""><Plus aria-hidden="true" />{t("blocks.addBlock")}</Button>
      {full && <p className="px-1 text-xs text-muted-foreground">{t("links.maxBlocks", { max: blocks.length })}</p>}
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

    <PhoneSheet open={Boolean(current)} onOpenChange={(open) => { if (!open) closeBlock(); }}>
      {current && <PhoneSheetContent title={current.label} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-drawer="">
        <div className="flex flex-col gap-4">{fields(current.id)}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={Boolean(chosen)} onOpenChange={(open) => { if (!open) setMenuFor(null); }}>
      {chosen && <PhoneSheetContent fit title={chosen.label} closeLabel={app("phoneBack")}>
        <div className="flex flex-col">
          <button type="button" className={phoneSheetOption} onClick={() => { onToggle(chosen.id); setMenuFor(null); }}>{chosen.hidden ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}{t(chosen.hidden ? "builder.show" : "builder.hide")}</button>
          <button type="button" className={cn(phoneSheetOption, "disabled:opacity-40")} disabled={position === 0} onClick={() => { onMove(chosen.id, -1); setMenuFor(null); }}><ArrowUp aria-hidden="true" />{t("builder.moveUp")}</button>
          <button type="button" className={cn(phoneSheetOption, "disabled:opacity-40")} disabled={position === blocks.length - 1} onClick={() => { onMove(chosen.id, 1); setMenuFor(null); }}><ArrowDown aria-hidden="true" />{t("builder.moveDown")}</button>
          <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => { onRemove(chosen.id); setMenuFor(null); }}><Trash2 aria-hidden="true" />{t("builder.remove")}</button>
        </div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={adding} onOpenChange={setAdding}>
      <PhoneSheetContent title={t("blocks.addBlock")} closeLabel={app("phoneBack")} className="h-[80dvh] overflow-y-auto" data-builder-add-drawer="">
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("builder.searchBlocks")} placeholder={t("builder.searchBlocks")} className="min-h-11 rounded-[13px] ps-10" />
        </div>
        {groups.map((group) => <section key={group} className="mb-3">
          <h3 className="mb-2 text-xs font-medium text-muted-foreground">{t(`builder.groups.${group}`)}</h3>
          <ul className="grid grid-cols-3 gap-2">{found.filter((option) => option.group === group).map((option) => <li key={option.key}>
            <button type="button" disabled={Boolean(option.disabled)} onClick={() => add(option)} data-builder-tile={option.key}
              className="flex h-full min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-xl border bg-card p-2 text-center text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45">
              <AppTile app={{ icon: option.icon, tone: option.tone }} className="size-8" />{option.name}
              {option.disabled && <span className="text-[12px] font-normal text-muted-foreground">{option.disabled}</span>}
            </button>
          </li>)}</ul>
        </section>)}
        {found.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{t("builder.noMatch")}</p>}
      </PhoneSheetContent>
    </PhoneSheet>

    <PhoneSheet open={Boolean(panel)} onOpenChange={(open) => { if (!open) setSection(null); }}>
      {panel && <PhoneSheetContent title={panel.title} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-panel={panel.id}>
        <div className="flex flex-col gap-4">{panel.body}</div></PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={publish.open} onOpenChange={publish.onOpenChange}>
      <PhoneSheetContent title={t("builder.publishTitle")} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-publish-drawer="">
        <div className="flex flex-col gap-4">{publish.body}</div></PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
