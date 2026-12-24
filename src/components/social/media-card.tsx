/** Derived from Shadcn UI Kit item attachment4 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { FileText, Film, ImagePlus, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { Attachment, AttachmentMedia } from "@/components/ui/attachment";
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
