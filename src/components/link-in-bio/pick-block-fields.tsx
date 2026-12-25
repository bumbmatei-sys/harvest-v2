/** Harvest-owned composition (drawings of 24 Dec 2026): a block that shows the newest three or up to three chosen: title, the order, "See all", and a new one. */
"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Plus, Search, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { GivingPanel } from "@/components/giving/ways-to-give-panel";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { useFormLayout } from "@/hooks/use-form-layout";
import { useMediaQuery } from "@/hooks/use-media-query";
import { bioLimits } from "@/lib/link-in-bio";
import { tapArea } from "@/lib/tap-area";
import { cn } from "@/lib/utils";

type Block = { id: string; title: string; mode: "latest" | "chosen"; slugs: string[]; seeAll: boolean };
export type PickItem = { slug: string; title: string; /** The picture or date, then the title and its line. */ row: ReactNode };
export type PickWords = { which: string; latest: string; pick: string; search: string; gone: string; add: (count: number) => string };
const most = 3;
// A line above every row but the first, set in from the card's sides as under "Latest 3".
const insetTop = "before:absolute before:inset-x-3.5 before:top-0 before:border-t before:border-border";

function Chosen({ item, slug, gone, onRemove }: { item: PickItem | undefined; slug: string; gone: string; onRemove: () => void }) {
  const t = useTranslations("LinkInBio.blocks");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: slug });
  const name = item?.title ?? gone;
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} data-article-chosen={slug} className={cn("relative flex min-h-[76px] items-center gap-2 bg-muted pe-1 not-first:before:absolute not-first:before:inset-x-3.5 not-first:before:top-0 not-first:before:border-t not-first:before:border-border", isDragging && "relative z-10 shadow-lg")}>
    <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={t("articleDrag", { title: name })}
      className="flex size-11 shrink-0 touch-none items-center justify-center text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><GripVertical aria-hidden="true" className="size-4" /></button>
    <span className="flex min-w-0 flex-1 items-center gap-3 py-1.5">{item ? item.row : <span className="text-sm text-muted-foreground">{name}</span>}</span>
    <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={t("articleRemove", { title: name })} onClick={onRemove}><X aria-hidden="true" /></Button>
  </li>;
}

export function PickBlockFields({ block, items, words, search, create, onChange, onFound, extra }: {
  /** A block's own choice, under "which". */ extra?: ReactNode;
  block: Block; /** The newest (or next) ones first, then any other already chosen or found. */ items: PickItem[]; words: PickWords;
  /** Looks past the ones already here. Without it, typing narrows the list. */ search?: (needle: string) => Promise<PickItem[] | { error: string }>;
  create?: { label: string; /** A problem to show, null once gone, undefined when the person stays. */ run: () => Promise<string | null | undefined> };
  onChange: (patch: Partial<Block>) => void; onFound?: (slug: string) => void;
}) {
  const t = useTranslations("LinkInBio.blocks"), app = useTranslations("ComponentsPhoneDrawer");
  const phone = useFormLayout(true, useMediaQuery("(max-width: 1023.98px)"));
  const [results, setResults] = useState<{ needle: string; items: PickItem[] } | null>(null);
  const [choosing, setChoosing] = useState(false), [picked, setPicked] = useState<string[]>([]), [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false), [error, setError] = useState("");
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const bySlug = (slug: string) => items.find((item) => item.slug === slug);
  // A block saved with more than three keeps them until one is removed.
  const room = Math.max(most, block.slugs.length);
  function reorder({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) onChange({ slugs: arrayMove(block.slugs, block.slugs.indexOf(String(active.id)), block.slugs.indexOf(String(over.id))) });
  }
  async function write() {
    if (!create) return;
    setCreating(true); setError("");
    const problem = await create.run();
    if (problem !== null) { setCreating(false); if (problem) setError(problem); }
  }
  const needle = query.trim();
  useEffect(() => {
    if (!choosing || !needle || !search) return;
    let current = true;
    const timer = setTimeout(async () => {
      const found = await search(needle);
      if (!current) return;
      if ("error" in found) setError(found.error); else { setError(""); setResults({ needle, items: found }); }
    }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [choosing, needle, search]);
  const first = items.slice(0, bioLimits.pickChoices);
  const listed = !needle ? [...first, ...items.slice(first.length).filter((item) => picked.includes(item.slug))]
    : !search ? items.filter((item) => item.title.toLowerCase().includes(needle.toLowerCase()))
    : results?.needle === needle ? results.items : [];
  const newOne = create && <Button type="button" variant="ghost" className="min-h-[54px] w-full justify-start px-3.5 text-base font-semibold text-primary" disabled={creating} onClick={() => void write()} data-article-new="">
    <Plus aria-hidden="true" />{create.label}</Button>;

  const picker = <>
      <div className="flex min-h-[52px] items-center gap-2 rounded-2xl bg-muted px-4"><Search aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
        <input type="search" className="min-h-11 w-full min-w-0 border-0 bg-transparent! p-0 text-base shadow-none outline-none" aria-label={words.search} placeholder={words.search} value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      <ul className="max-h-[45dvh] divide-y overflow-y-auto">{listed.map((post) => {
        const place = picked.indexOf(post.slug);
        return <li key={post.slug}><button type="button" aria-pressed={place >= 0} disabled={place < 0 && picked.length >= most} data-article-option={post.slug}
          onClick={() => { if (place < 0) onFound?.(post.slug); setPicked((list) => place >= 0 ? list.filter((slug) => slug !== post.slug) : [...list, post.slug]); }}
          className="flex w-full items-center gap-3 rounded-lg py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-45">
          {post.row}
          <span aria-hidden="true" className={cn("grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold", place >= 0 && "border-primary bg-primary text-primary-foreground")}>{place >= 0 ? place + 1 : ""}</span>
        </button></li>;
      })}</ul>
      {newOne}
      <Button type="button" data-accent-action="" className="min-h-[52px] w-full rounded-full text-base" onClick={() => { onChange({ slugs: picked }); setChoosing(false); }}>{words.add(picked.length)}</Button>
  </>;

  return <div className="grid gap-4 sm:col-span-2" data-article-block-fields="">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <Field><FieldLabel htmlFor={`ar-${block.id}`}>{t("giveHeading")}</FieldLabel>
      <Input id={`ar-${block.id}`} className="min-h-11" maxLength={bioLimits.messageTitle} value={block.title} onChange={(event) => onChange({ title: event.target.value })} /></Field>
    <div className="grid gap-2"><p className="text-sm font-medium" id={`ar-which-${block.id}`}>{words.which}</p>
      <div role="group" aria-labelledby={`ar-which-${block.id}`} className="grid grid-cols-2 gap-2">
        {(["latest", "chosen"] as const).map((mode) => <button key={mode} type="button" aria-pressed={block.mode === mode} onClick={() => onChange({ mode })} data-article-mode={mode}
          className={cn("min-h-11 rounded-full border-2 border-transparent bg-muted text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", block.mode === mode && "border-primary bg-selected")}>{mode === "latest" ? words.latest : t("articleChoose")}</button>)}
      </div>
    </div>
    {extra}
    <div className="overflow-hidden rounded-[20px] bg-muted">
      {block.mode === "latest" ? <ul className="divide-y px-3.5">{items.slice(0, most).map((item) => <li key={item.slug} className="flex items-center gap-3 py-2.5" data-article-latest="">{item.row}</li>)}</ul>
        : <><DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis]} onDragEnd={reorder}>
          <SortableContext items={block.slugs} strategy={verticalListSortingStrategy}>
            <ul>{block.slugs.map((slug) => <Chosen key={slug} slug={slug} item={bySlug(slug)} gone={words.gone} onRemove={() => onChange({ slugs: block.slugs.filter((x) => x !== slug) })} />)}</ul>
          </SortableContext>
        </DndContext>
        <div className={cn("relative flex items-center justify-between gap-2 pe-3.5", block.slugs.length > 0 && insetTop)}>
          <Button type="button" variant="ghost" className="min-h-[54px] justify-start px-3.5 text-base font-semibold text-primary" data-article-pick="" onClick={() => { setPicked(block.slugs); setQuery(""); setChoosing(true); }}><Plus aria-hidden="true" />{words.pick}</Button>
          <span className="text-[13px] text-muted-foreground">{t("articleCount", { count: block.slugs.length, max: room })}</span>
        </div></>}
      {block.mode === "latest" && newOne}
    </div>
    <label className="flex min-h-[52px] items-center justify-between gap-3 rounded-[20px] bg-muted px-4 font-medium">{t("articleSeeAll")}
      <Switch className={tapArea.switch} checked={block.seeAll} onCheckedChange={(seeAll) => onChange({ seeAll })} /></label>
    {/* On a phone the same sheet as the block's own drawer, so title, close and sides line up. */}
    {choosing && (phone ? <PhoneSheet open onOpenChange={(open) => { if (!open) setChoosing(false); }}>
      <PhoneSheetContent fit title={words.pick} closeLabel={app("close")} className="overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]" data-article-choose="">
        <div className="flex shrink-0 flex-col gap-4">{picker}</div></PhoneSheetContent></PhoneSheet>
      : <GivingPanel title={words.pick} onClose={() => setChoosing(false)} data-article-choose="">{picker}</GivingPanel>)}
  </div>;
}
