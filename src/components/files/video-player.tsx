/** Derived from Shadcn UI Kit item video-player1 (premium), registry retrieved 2026-12-12, approved 2026-12-12 (FA-9 in-app only files). Local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Slider } from "radix-ui";
import {
  GaugeIcon,
  Loader2Icon,
  MaximizeIcon,
  MinimizeIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  TriangleAlertIcon,
  Volume1Icon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function formatTime(seconds: number, guide = seconds) {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  if (h > 0 || guide >= 3600) return `${h}:${String(m).padStart(2, "0")}:${s}`;
  return `${m}:${s}`;
}

const controlButton =
  "text-(--video-player-fg) hover:bg-(--video-player-fg)/15 hover:text-(--video-player-fg) focus-visible:border-transparent focus-visible:ring-(--video-player-fg)/50 aria-pressed:bg-(--video-player-fg)/15 dark:hover:bg-(--video-player-fg)/15 [&_svg:not([class*='size-'])]:size-5";

type State = { paused: boolean; ended: boolean; time: number; duration: number; buffered: number; volume: number; muted: boolean; rate: number;
  waiting: boolean; error: boolean; fullscreen: boolean };
const initial: State = { paused: true, ended: false, time: 0, duration: 0, buffered: 0, volume: 1, muted: false, rate: 1, waiting: false, error: false, fullscreen: false };

/**
 * The in-app player for a course or product video or audio file (FA-9): the kit's frame, gradient control bar, seek bar with the buffered range,
 * play, mute and volume, time, the speed menu and full screen (video only), and its loading, big play and error overlays. Kit changes: the kit's
 * `@ui-sdk` primitives (not installed in Harvest) become a native media element with React state, the shared Button and DropdownMenu and the
 * radix Slider; the kit's fixed black and white become theme tokens; tooltips, captions, picture in picture and keyboard feedback are left out.
 * The media has no download control (`controlsList="nodownload"`, no context menu): the file stays inside Harvest.
 */
export function VideoPlayer({ src, kind, label, className }: { src: string; kind: "video" | "audio"; label: string; className?: string }) {
  const t = useTranslations("FileViewer");
  const root = React.useRef<HTMLDivElement>(null);
  const media = React.useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [state, setState] = React.useState<State>(initial);
  /** The player while it is full screen: the speed menu opens inside it then (a menu outside the full-screen element is not shown). */
  const [holder, setHolder] = React.useState<HTMLDivElement | null>(null);
  const update = React.useCallback(() => {
    const element = media.current;
    if (!element) return;
    const buffered = element.buffered.length && element.duration ? element.buffered.end(element.buffered.length - 1) / element.duration : 0;
    setState((current) => ({ ...current, paused: element.paused, ended: element.ended, time: element.currentTime,
      duration: Number.isFinite(element.duration) ? element.duration : 0, buffered, volume: element.volume, muted: element.muted, rate: element.playbackRate }));
  }, []);
  React.useEffect(() => {
    const changed = () => {
      const on = document.fullscreenElement !== null && document.fullscreenElement === root.current;
      setHolder(on ? root.current : null);
      setState((current) => ({ ...current, fullscreen: on }));
    };
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);

  const toggle = () => {
    const element = media.current;
    if (!element) return;
    if (element.paused || element.ended) void element.play().catch(() => {}); else element.pause();
  };
  const seek = (value: number) => { if (media.current) media.current.currentTime = clamp(value, 0, state.duration || 0); update(); };
  const setVolume = (value: number) => { const element = media.current; if (!element) return; element.volume = value; element.muted = value === 0; update(); };
  const mute = () => { const element = media.current; if (!element) return; element.muted = !element.muted; if (!element.muted && element.volume === 0) element.volume = 1; update(); };
  const setRate = (value: string) => { if (media.current) media.current.playbackRate = Number(value); update(); };
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void root.current?.requestFullscreen?.().catch(() => {});
  };

  const video = kind === "video";
  const playLabel = state.ended ? t("replay") : state.paused ? t("play") : t("pause");
  const events = { onLoadedMetadata: update, onTimeUpdate: update, onProgress: update, onPlay: update, onPause: update, onEnded: update, onVolumeChange: update,
    onRateChange: update, onDurationChange: update, onWaiting: () => setState((s) => ({ ...s, waiting: true })), onPlaying: () => setState((s) => ({ ...s, waiting: false })),
    onCanPlay: () => setState((s) => ({ ...s, waiting: false })), onError: () => setState((s) => ({ ...s, error: true, waiting: false })),
    onContextMenu: (event: React.MouseEvent) => event.preventDefault() };

  return (
    <div
      ref={root}
      role="region"
      aria-label={label}
      data-file-player={kind}
      className={cn(
        "group/video-player @container relative isolate flex w-full flex-col overflow-hidden rounded-xl bg-muted text-foreground outline-none select-none [--video-player-accent:var(--primary)] [--video-player-fg:var(--foreground)]",
        video ? "aspect-video" : "min-h-40 justify-end border",
        "data-fullscreen:aspect-auto data-fullscreen:h-full data-fullscreen:rounded-none",
        className,
      )}
      data-fullscreen={state.fullscreen || undefined}
    >
      {video
        ? <video ref={media} src={src} preload="metadata" playsInline controlsList="nodownload noremoteplayback" disablePictureInPicture
          className="absolute inset-0 size-full bg-muted object-contain" onClick={toggle} {...events} />
        : <audio ref={media} src={src} preload="metadata" controlsList="nodownload noremoteplayback" {...events} />}
      {!video && <div className="absolute inset-x-0 top-0 flex items-center justify-center pt-8 text-muted-foreground" aria-hidden="true"><Volume2Icon className="size-10" /></div>}
      {state.waiting && !state.error && <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-background/60">
          <Loader2Icon aria-hidden="true" className="size-8 animate-spin motion-reduce:animate-[spin_2s_linear_infinite]" />
        </span>
      </div>}
      {video && state.paused && !state.error && <button type="button" aria-label={playLabel} onClick={toggle}
        className="absolute top-1/2 left-1/2 z-20 hidden size-14 @md:flex -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-background/70 text-foreground backdrop-blur-sm transition-[scale,background-color] hover:scale-105 hover:bg-background/90 motion-reduce:transition-none motion-reduce:hover:scale-100 @md:size-16 [&_svg]:size-6 @md:[&_svg]:size-7">
        {state.ended ? <RotateCcwIcon aria-hidden="true" /> : <PlayIcon aria-hidden="true" className="translate-x-0.5 fill-current" />}
      </button>}
      {state.error && <div role="alert" className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-background/90 p-6 text-center">
        <span className="flex size-10 items-center justify-center rounded-full bg-muted">
          <TriangleAlertIcon aria-hidden="true" className="size-5" />
        </span>
        <p className="text-sm font-medium">{t(video ? "videoUnavailable" : "audioUnavailable")}</p>
      </div>}
      <div className="relative z-20 mt-auto flex flex-col gap-1 bg-linear-to-t from-background/90 via-background/60 to-transparent px-2 pt-10 pb-1.5 @md:px-3 @md:pb-2" data-file-player-controls="">
        <Slider.Root
          value={[Math.min(state.time, state.duration || 0)]}
          min={0}
          max={state.duration || 1}
          step={0.01}
          disabled={!state.duration}
          onValueChange={([next]) => seek(next)}
          className="group/seek relative flex h-11 w-full cursor-pointer touch-none items-center data-disabled:cursor-default data-disabled:opacity-60 lg:h-5"
        >
          <Slider.Track
            style={{ "--video-buffered": `${state.buffered * 100}%` } as React.CSSProperties}
            className="relative h-1 w-full rounded-full bg-(--video-player-fg)/25 transition-[height] group-hover/seek:h-1.5 motion-reduce:transition-none"
          >
            <div
              aria-hidden="true"
              className="absolute inset-y-0 start-0 w-(--video-buffered) rounded-full bg-(--video-player-fg)/35"
            />
            <Slider.Range className="absolute h-full rounded-full bg-(--video-player-accent)" />
          </Slider.Track>
          <Slider.Thumb
            aria-label={t("seek")}
            aria-valuetext={t("timeOf", { time: formatTime(state.time, state.duration), duration: formatTime(state.duration) })}
            className="block size-3.5 rounded-full bg-(--video-player-accent) shadow outline-none focus-visible:ring-[3px] focus-visible:ring-(--video-player-accent)/50"
          />
        </Slider.Root>
        <div className="flex items-center gap-0.5 @md:gap-1">
          <Button type="button" variant="ghost" size="icon-responsive" aria-label={playLabel} className={controlButton} onClick={toggle}>
            {state.ended ? <RotateCcwIcon aria-hidden="true" /> : state.paused ? <PlayIcon aria-hidden="true" className="fill-current" /> : <PauseIcon aria-hidden="true" className="fill-current" />}
          </Button>
          <div className="group/volume flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon-responsive" aria-label={state.muted || state.volume === 0 ? t("unmute") : t("mute")} className={controlButton} onClick={mute}>
              {state.muted || state.volume === 0 ? (
                <VolumeXIcon aria-hidden="true" />
              ) : state.volume < 0.5 ? (
                <Volume1Icon aria-hidden="true" />
              ) : (
                <Volume2Icon aria-hidden="true" />
              )}
            </Button>
            <Slider.Root value={[state.muted ? 0 : state.volume]} min={0} max={1} step={0.05} onValueChange={([next]) => setVolume(next)}
              className="group/volume relative hidden h-8 w-16 cursor-pointer touch-none items-center @md:flex @md:w-20">
              <Slider.Track className="relative h-1 w-full rounded-full bg-(--video-player-fg)/30">
                <Slider.Range className="absolute h-full rounded-full bg-(--video-player-accent)" />
              </Slider.Track>
              <Slider.Thumb
                aria-label={t("volume")}
                className="block size-3 rounded-full bg-(--video-player-accent) shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-(--video-player-accent)/50"
              />
            </Slider.Root>
          </div>
          <div dir="ltr" className="flex items-center px-1 text-xs font-medium tabular-nums text-(--video-player-fg)/90 @md:text-sm" data-file-player-time="">
            <span>{formatTime(state.time, state.duration)}</span>
            <span aria-hidden="true" className="px-1 opacity-60">
              {t("timeSeparator")}
            </span>
            <span className="opacity-60">{formatTime(state.duration)}</span>
          </div>
          <div className="flex-1" />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("speed")} className={controlButton}><GaugeIcon aria-hidden="true" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" container={holder ?? undefined}>
              <DropdownMenuLabel>{t("speed")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={String(state.rate)} onValueChange={setRate}>
                {SPEEDS.map((speed) => <DropdownMenuRadioItem key={speed} value={String(speed)} className="min-h-11 lg:min-h-8">{speed === 1 ? t("normal") : t("rate", { rate: speed })}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {video && <Button type="button" variant="ghost" size="icon-responsive" aria-label={state.fullscreen ? t("exitFullscreen") : t("fullscreen")} className={controlButton} onClick={fullscreen}>
            {state.fullscreen ? <MinimizeIcon aria-hidden="true" /> : <MaximizeIcon aria-hidden="true" />}
          </Button>}
        </div>
      </div>
    </div>
  );
}
