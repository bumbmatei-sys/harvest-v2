"use client";
/* eslint-disable @next/next/no-img-element -- signed redirects from the server, not optimisable */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronLeft, GripVertical, Plus, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { TeamChooser } from "@/components/blog/team-chooser";
import { useFileUrl } from "@/components/blog/use-file-url";
import type { AlbumState } from "@/components/blog/use-album";
import { coverMimes } from "@/lib/forum";
import { albumLimits, type AlbumPhoto } from "@/lib/blog-album";
import { cn } from "@/lib/utils";

/** Choosing many photos at once from the device. */
export function AlbumFileInput({ state, inputRef }: { state: AlbumState; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const t = useTranslations("Blog.album");
  return <input ref={inputRef} type="file" multiple accept={coverMimes.join(",")} className="sr-only" tabIndex={-1} aria-label={t("add")} disabled={!state.album || Boolean(state.busy)} data-album-input
    onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) void state.add(files); }} />;
}

/**
 * The album as its writer arranges it: a grid that is dragged (or moved with the keyboard) into order; the chosen photo has its caption, the cover switch and
 * "remove" under the grid. Every change is saved at once; the cover is part of the article and saves with it.
 */
export function AlbumPanel({ tenantId, postId, state, coverId, onCover, narrow = false }: { tenantId: string; postId: string; state: AlbumState; coverId: string | null; onCover: (fileId: string | null) => void; /** The side panel on a computer: four across. */ narrow?: boolean }) {
  const t = useTranslations("Blog.album");
  const [chosen, setChosen] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const photos = state.album?.photos ?? [];
  const selected = photos.find((photo) => photo.fileId === chosen) ?? photos[0];
  function dragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) state.move(String(active.id), String(over.id));
  }
  return <div className="space-y-3" data-album-panel>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={dragEnd}>
      <SortableContext items={photos.map((photo) => photo.fileId)} strategy={rectSortingStrategy}>
        <ul className={cn("m-0 grid list-none gap-2 p-0", narrow ? "grid-cols-3 xl:grid-cols-4" : "grid-cols-3")}>
          {photos.map((photo, index) => <Tile key={photo.fileId} tenantId={tenantId} photo={photo} position={index + 1} selected={photo.fileId === selected?.fileId} cover={photo.fileId === coverId} onSelect={() => setChosen(photo.fileId)} />)}
        </ul>
      </SortableContext>
    </DndContext>
    {narrow && photos.length > 1 && <p className="text-xs text-muted-foreground">{t("dragHint")}</p>}
    {selected && <>
      <Caption key={selected.fileId} value={selected.caption} held={state.unsaved[selected.fileId]} label={t("caption", { position: photos.indexOf(selected) + 1 })} placeholder={t("captionPlaceholder")}
        onSave={(caption) => state.caption(selected.fileId, caption)} />
      <Label className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-card px-4 font-medium shadow-soft">{t("useAsCover")}
        <Switch checked={selected.fileId === coverId} onCheckedChange={(on) => onCover(on ? selected.fileId : null)} /></Label>
      <Button type="button" variant="ghost" className="min-h-11 w-full text-destructive" disabled={Boolean(state.busy)} onClick={() => void state.remove(selected.fileId)}>
        <Trash2 aria-hidden="true" />{t("remove")}</Button>
    </>}
    {narrow && <AlbumFileInput state={state} inputRef={input} />}
    {/* The phone screen has its "+" in the title bar. */}
    {narrow ? <Button type="button" variant="secondary" className="h-12 w-full rounded-full" disabled={!state.album || Boolean(state.busy) || photos.length >= albumLimits.photos} onClick={() => input.current?.click()}>
      {state.busy ? <><Spinner decorative size="sm" />{state.busy}</> : <><Plus aria-hidden="true" />{t("add")}</>}</Button>
      : state.busy ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner decorative size="sm" />{state.busy}</p> : null}
    {state.album?.project && <TeamChooser tenantId={tenantId} postId={postId} state={state} />}
    <p role="status" className="sr-only">{state.busy}</p>
    {state.error && <p role="alert" className="text-sm whitespace-pre-line text-destructive">{state.error}</p>}
    <p className="text-xs text-muted-foreground">{t("location")}</p>
  </div>;
}

function Tile({ tenantId, photo, position, selected, cover, onSelect }: { tenantId: string; photo: AlbumPhoto; position: number; selected: boolean; cover: boolean; onSelect: () => void }) {
  const t = useTranslations("Blog.album"), { url } = useFileUrl(tenantId, photo.fileId);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: photo.fileId });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative aspect-square min-w-0", isDragging && "z-10")} data-album-tile>
    <button type="button" aria-pressed={selected} aria-label={t("choose", { position })} onClick={onSelect}
      className={cn("block size-full overflow-hidden rounded-xl bg-muted outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", selected && "ring-3 ring-ring")}>
      {url && <img src={url} alt={photo.caption || photo.name} draggable={false} className="size-full object-cover" />}
    </button>
    <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={t("move", { position })} onClick={onSelect} className="absolute start-0 top-0 flex size-11 touch-none items-start justify-start p-1.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="flex size-6 items-center justify-center rounded-lg bg-background/85 text-foreground"><GripVertical aria-hidden="true" className="size-4" /></span></button>
    {cover && <span className="pointer-events-none absolute bottom-1.5 start-1.5 rounded-lg bg-background/85 px-2 py-0.5 text-xs font-semibold text-foreground">{t("cover")}</span>}
  </li>;
}

/** The caption is saved shortly after typing stops, on leaving the field, and when the screen closes with it still open. */
function Caption({ value, held, label, placeholder, onSave }: { value: string; /** Typed earlier and not saved: shown again, and sent at the next chance. */ held?: string; label: string; placeholder: string; onSave: (caption: string) => Promise<boolean> }) {
  const [text, setText] = useState(held ?? value);
  const sent = useRef(value), latest = useRef({ text, onSave });
  useEffect(() => { latest.current = { text, onSave }; });
  const flush = useRef(() => {
    const next = latest.current.text.trim(), before = sent.current;
    if (next === before) return;
    sent.current = next;
    // A save that did not go through is tried again at the next chance.
    void latest.current.onSave(next).then((ok) => { if (!ok && sent.current === next) sent.current = before; });
  });
  useEffect(() => { const timer = setTimeout(flush.current, 800); return () => clearTimeout(timer); }, [text]);
  useEffect(() => { const last = flush.current; return () => last(); }, []);
  return <Textarea rows={2} value={text} maxLength={albumLimits.caption} aria-label={label} placeholder={placeholder} className="rounded-2xl" onChange={(event) => setText(event.target.value)} onBlur={() => flush.current()} />;
}

/** Said on the article itself, so it is seen after the album is closed. */
export function UnsavedCaptions({ state }: { state: AlbumState }) {
  const t = useTranslations("Blog.album");
  if (!Object.keys(state.unsaved).length) return null;
  return <Alert variant="destructive" role="alert" data-album-unsaved=""><AlertDescription className="flex flex-wrap items-center gap-3">{t("captionNotSaved")}
    <Button type="button" variant="outline" className="min-h-11" onClick={state.retryCaptions}>{t("tryAgain")}</Button></AlertDescription></Alert>;
}

/** The album's own screen on a phone: back, the count, "+", the grid and "Done". */
export function AlbumScreen({ open, onOpenChange, tenantId, postId, state, coverId, onCover }: { open: boolean; onOpenChange: (open: boolean) => void; tenantId: string; postId: string; state: AlbumState; coverId: string | null; onCover: (fileId: string | null) => void }) {
  const t = useTranslations("Blog.album");
  const input = useRef<HTMLInputElement>(null);
  const count = state.album?.photos.length ?? 0;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent showCloseButton={false} className="flex h-dvh max-h-none w-screen max-w-none flex-col gap-0 rounded-none border-0 bg-background p-0 pt-[env(safe-area-inset-top)] sm:max-w-none" data-album-screen>
      <div className="flex items-center gap-3 p-3">
        <Button type="button" variant="secondary" size="icon" className="size-11 rounded-full" aria-label={t("back")} onClick={() => onOpenChange(false)}><ChevronLeft aria-hidden="true" /></Button>
        <div className="min-w-0 flex-1 text-center"><DialogTitle className="text-base font-semibold">{t("title")}</DialogTitle><DialogDescription className="text-xs">{t("count", { count })}</DialogDescription></div>
        <Button type="button" variant="secondary" size="icon" className="size-11 rounded-full" aria-label={t("add")} disabled={!state.album || Boolean(state.busy) || count >= albumLimits.photos} onClick={() => input.current?.click()}><Plus aria-hidden="true" /></Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <AlbumFileInput state={state} inputRef={input} />
        <AlbumPanel tenantId={tenantId} postId={postId} state={state} coverId={coverId} onCover={onCover} />
      </div>
      <div className="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]"><Button type="button" className="h-12 w-full rounded-full" onClick={() => onOpenChange(false)}>{t("done")}</Button></div>
    </DialogContent>
  </Dialog>;
}
