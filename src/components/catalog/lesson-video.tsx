"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { videoEmbedUrl, type LessonVideo } from "@/lib/lesson-video";

/**
 * A lesson video behind a click-to-load facade: nothing is requested from the video's host (no frame, thumbnail or script) until the learner presses
 * play. The frame then loads the privacy-friendly embed address built from the stored provider and id only, with autoplay, a sandbox and the origin
 * as the only referrer.
 */
export function LessonVideoPlayer({ video, title, embedSrc, opened = false, poster, art, caption, quiet = false }: { video: LessonVideo; title: string; /** Words shown under the picture, before the note. */ caption?: React.ReactNode;
  /** Show the frame at once: the editor's preview of a link its author has just pasted. */ opened?: boolean;
  /** Our own picture behind the play button (a livestream's cover); nothing from the video's host. */ poster?: string; /** A drawing behind the play button where there is no picture. */ art?: React.ReactNode;
  /** A caller-built embed address (Community Live: no autoplay parameter, per the Live spec); the frame then does not request autoplay either. */
  embedSrc?: string;
  /** The builder's drawing: a dark play mark on the cover, no words under it. */ quiet?: boolean }) {
  const t = useTranslations("CatalogPublic");
  const [playing, setPlaying] = useState(opened);
  const src = embedSrc ?? (opened ? videoEmbedUrl(video)?.replace(/([?&])autoplay=1&?/, "$1") : videoEmbedUrl(video));
  if (!src) return null;
  if (playing) return <><div className="aspect-video w-full overflow-hidden rounded-lg border bg-muted">
    <iframe src={src} title={t("videoTitle", { title })} className="size-full" allow={embedSrc ? "encrypted-media; picture-in-picture; fullscreen" : "autoplay; encrypted-media; picture-in-picture; fullscreen"} allowFullScreen
      referrerPolicy="strict-origin" sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" data-lesson-video-frame />
  </div>{caption}</>;
  return <div className="space-y-2">
    <button type="button" onClick={() => setPlaying(true)} data-lesson-video-facade
      className="group relative isolate flex aspect-video w-full overflow-hidden flex-col items-center justify-center gap-3 rounded-lg border bg-muted text-foreground outline-none transition-colors hover:bg-muted/70 focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {/* A signed, short-lived address: next/image cannot cache it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {poster && <img src={poster} alt="" className="absolute inset-0 -z-10 size-full object-cover" />}
      {!poster && art && <span aria-hidden="true" className="absolute inset-0 -z-10">{art}</span>}
      <span aria-hidden="true" className={cn("flex size-16 items-center justify-center rounded-full shadow-sm", quiet ? "bg-foreground/60 text-background" : "bg-primary text-primary-foreground")}><Play className="size-7 translate-x-0.5" fill={quiet ? "currentColor" : "none"} /></span>
      <span className={quiet ? "sr-only" : poster || art ? "rounded-full bg-background/80 px-3 py-1 text-sm font-medium" : "text-sm font-medium"}>{t("playVideo")}</span>
    </button>
    {caption}
  </div>;
}
