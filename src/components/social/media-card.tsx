/** Derived from Shadcn UI Kit item attachment4 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Film, ImagePlus, Pencil, Play, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Attachment, AttachmentMedia } from "@/components/ui/attachment";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import type { Attachment as Item } from "@/lib/social/composer-state";
import { cn } from "@/lib/utils";

/**
 * A thumbnail that never shows a broken image: when the file cannot be decoded (or has no preview yet) a neutral tile with the file-type icon takes its
 * place. `alt` names the picture; on a tile it is read but not shown. `play` marks a video's first frame.
 */
export function MediaThumb({ item, alt = "", play = false }: { item: Item; alt?: string; play?: boolean }) {
  const [broken, setBroken] = useState(false);
  const tile = item.kind === "video" ? <Film aria-hidden="true" /> : item.kind === "document" ? <FileText aria-hidden="true" /> : <ImagePlus aria-hidden="true" />;
  const fallback = <span className="flex size-full items-center justify-center bg-muted text-muted-foreground [&_svg]:size-5" data-testid="media-tile">{tile}{alt && <span className="sr-only">{alt}</span>}</span>;
  if (broken || !item.previewUrl) return fallback;
  // eslint-disable-next-line @next/next/no-img-element -- a local blob preview, not an optimisable asset
  if (item.kind === "image" || item.kind === "gif") return <img src={item.previewUrl} alt={alt} onError={() => setBroken(true)} className="size-full object-cover" />;
  if (item.kind !== "video") return fallback;
  return <>
    <video src={`${item.previewUrl}#t=0.1`} muted playsInline preload="metadata" aria-label={alt || undefined} onError={() => setBroken(true)} className="size-full object-cover" />
    {play && <span aria-hidden="true" className="absolute inset-0 m-auto flex size-10 items-center justify-center rounded-full bg-background/80 text-foreground" data-testid="media-play"><Play className="size-5" /></span>}
  </>;
}

const cardState = (item: Item) => item.phase === "ready" ? "done" : item.phase === "failed" || item.phase === "quarantined" ? "error" : item.phase === "verifying" ? "processing" : "uploading";

/**
 * One file in the post: the picture fills the card from edge to edge down to the row of actions (`children`). No file name and no type line; what is
 * still happening (preparing, uploading, couldn't upload) is said on top of the picture. The name stays as the picture's label without a description.
 */
export function MediaCard({ item, className, children }: { item: Item; className?: string; children: React.ReactNode }) {
  const t = useTranslations("SocialPublish.media");
  const status = item.phase === "ready" ? null : item.phase === "hashing" ? t("preparing", { percent: item.progress }) : item.phase === "uploading" ? t("uploading", { percent: item.progress })
    : item.phase === "verifying" ? t("verifying") : item.phase === "quarantined" ? t("quarantined") : item.error ?? t("failed");
  const failed = item.phase === "failed" || item.phase === "quarantined";
  return <Attachment orientation="vertical" state={cardState(item)} className={cn("w-full gap-0 overflow-hidden has-data-[slot=attachment-media]:p-0", className)}>
    <AttachmentMedia className="aspect-[4/3] rounded-none">
      <MediaThumb item={item} alt={item.altText || item.name} play />
      {status && <div className="absolute inset-x-0 bottom-0 space-y-1 bg-card/90 px-2 py-1" data-testid="media-status">
        <p className={cn("text-xs", failed ? "text-destructive" : "text-muted-foreground")}>{status}</p>
        {(item.phase === "hashing" || item.phase === "uploading") && <Progress value={item.progress} aria-label={t("progressLabel", { name: item.name })} className="h-1.5" />}
      </div>}
    </AttachmentMedia>
    {children}
  </Attachment>;
}

/** Every button of a card takes an equal part of the row, 44px high. */
const part = "h-11 min-w-0 flex-1 rounded-none px-0 lg:h-11 has-[>svg]:px-0";
type Way = "earlier" | "later";

/**
 * The row under a picture: an arrow only where the picture can go that way, the description pencil and remove. While a file is not ready it is one
 * button to take it away.
 */
export function MediaActions({ item, index, count, onMove, onRemove, onCancel, onAlt }: {
  item: Item; index: number; count: number; onMove: (to: number, way: Way) => void; onRemove: () => void; onCancel: () => void; onAlt: (key: string, text: string) => void;
}) {
  const t = useTranslations("SocialPublish.media"), failed = item.phase === "failed" || item.phase === "quarantined";
  return <div className="flex w-full items-stretch" data-testid="media-actions">
    {item.phase !== "ready" ? <Button type="button" variant="ghost" size="responsive" className={part} onClick={failed ? onRemove : onCancel}><X aria-hidden="true" />{t(failed ? "dismiss" : "cancel")}</Button> : <>
      {index > 0 && <Button type="button" variant="ghost" size="responsive" className={part} data-move="earlier" aria-label={t("moveEarlier", { name: item.name })} onClick={() => onMove(index - 1, "earlier")}><ChevronLeft aria-hidden="true" className="rtl:rotate-180" /></Button>}
      {index < count - 1 && <Button type="button" variant="ghost" size="responsive" className={part} data-move="later" aria-label={t("moveLater", { name: item.name })} onClick={() => onMove(index + 1, "later")}><ChevronRight aria-hidden="true" className="rtl:rotate-180" /></Button>}
      {(item.kind === "image" || item.kind === "gif") && <AltText item={item} onAlt={onAlt} />}
      <Button type="button" variant="ghost" size="responsive" className={part} aria-label={t("remove", { name: item.name })} onClick={onRemove}><X aria-hidden="true" /></Button>
    </>}
  </div>;
}

/** Moving a card takes its button out of the page for a moment: focus goes back to the moved card's arrow (the other one at either end). */
export function useMoveFocus(list: React.RefObject<HTMLElement | null>, attachments: readonly Item[]) {
  const moved = useRef<{ key: string; way: Way } | null>(null);
  useEffect(() => {
    const last = moved.current;
    if (!last) return;
    moved.current = null;
    const card = list.current?.querySelector(`[data-media-key="${last.key}"]`);
    (card?.querySelector<HTMLElement>(`[data-move="${last.way}"]`) ?? card?.querySelector<HTMLElement>("[data-move]"))?.focus();
  }, [list, attachments]);
  return (key: string, way: Way) => { moved.current = { key, way }; };
}

export function AltText({ item, onAlt }: { item: Item; onAlt: (key: string, text: string) => void }) {
  const t = useTranslations("SocialPublish.media");
  return <Popover><PopoverTrigger asChild>
    <Button type="button" variant="ghost" size="responsive" aria-label={t("altFor", { name: item.name })} className={cn(part, item.altText && "text-primary")}><Pencil aria-hidden="true" /></Button>
  </PopoverTrigger>
    <PopoverContent className="w-72 space-y-2">
      <label htmlFor={`alt-${item.key}`} className="text-sm font-medium">{t("altLabel")}</label>
      <Input id={`alt-${item.key}`} value={item.altText} maxLength={1000} onChange={(event) => onAlt(item.key, event.target.value)} className="min-h-11 lg:min-h-9" />
    </PopoverContent></Popover>;
}
