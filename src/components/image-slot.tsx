/** Harvest-owned: the picture that is its own upload area (page builder, founder 23 Dec 2026). No kit code; composed from the installed shadcn Button, Dialog and Progress and the shared PhoneSheet and FilePicker. Notes in docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Camera, Crop as CropIcon, FolderOpen, ImagePlus, Trash2, Upload } from "lucide-react";
import { FilePicker } from "@/components/docs/file-picker";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useMediaQuery } from "@/hooks/use-media-query";
import { coverAccept, coverMaxMb } from "@/lib/event-cover";
import { cropRect, croppedFile, maxZoom, startCrop, type Crop } from "@/lib/image-crop";
import { checkFile, publicPicturePolicy, veryLargePicture } from "@/lib/media-upload";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

export type ImageShape = "cover" | "circle" | "square";
/** Width over height of what is kept: the cover as the page shows it, a circle or a square. */
const aspects: Record<ImageShape, number> = { cover: 3, circle: 1, square: 1 };
type Problem = { message: string; retry?: () => void };

/**
 * One picture, everywhere one is chosen. Empty, the whole shape is one button; filled, the picture carries a small camera button. A tap offers
 * Upload, Choose from Files, Adjust and Remove (with Undo). A new file is moved and zoomed in its real shape first, and only the chosen part is
 * uploaded. Progress and failures show inside the picture; a desktop also takes a dropped file. Each action returns an error message or null.
 */
export function ImageSlot({ shape, url, label, tenantId, disabled = false, onFile, onLibrary, onRemove, removeLabel, bytes, ratio, pill = false, onUndo, onUrlFailed, children, className }: {
  shape: ImageShape; url: string | null; /** What the picture is, lower case: "cover", "photo", "logo". */ label: string; tenantId: string; disabled?: boolean;
  onFile: (file: File, onProgress: (percent: number) => void) => Promise<string | null>;
  onLibrary?: (fileId: string) => Promise<string | null>;
  onRemove?: () => Promise<string | null>; /** When taking it off means going back to another picture. */ removeLabel?: string; /** Our own address for the stored picture's bytes; without it there is no Adjust (the storage cannot be read by a page). */ bytes?: string; onUndo?: () => Promise<string | null>;
  onUrlFailed?: () => void;
  /** A cover's width over its height; 3 unless said (2 is about 176px on a phone). */ ratio?: number; /** The change button says what it does ("Change cover") instead of being a camera alone. */ pill?: boolean;
  /** What an empty shape shows behind its button (initials, a gradient). */
  children?: ReactNode; className?: string;
}) {
  const t = useTranslations("ImageSlot"), uploads = useTranslations("Uploads.problems");
  const phone = useMediaQuery("(max-width: 767px)");
  const [menu, setMenu] = useState(false), [library, setLibrary] = useState(false), [adjust, setAdjust] = useState<{ blob: Blob; name: string; src: string } | null>(null);
  const [progress, setProgress] = useState<number | null>(null), [problem, setProblem] = useState<Problem | null>(null), [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null), latest = useRef(0);
  useEffect(() => () => { if (adjust) URL.revokeObjectURL(adjust.src); }, [adjust]);
  const busy = progress !== null, filled = Boolean(url);

  async function send(file: File) {
    setProblem(null); setProgress(0);
    const failed = await onFile(file, setProgress).catch(() => t("failed"));
    setProgress(null);
    if (failed) setProblem({ message: failed, retry: () => void send(file) });
  }
  /** A new file is adjusted first; a wrong one is refused with what is accepted. */
  async function take(chosen: File | undefined) {
    if (!chosen || disabled || busy) return;
    const mine = ++latest.current, checked = await checkFile(chosen, publicPicturePolicy);
    // Another picture was chosen meanwhile.
    if (mine !== latest.current) return;
    if (!checked.ok) { setProblem({ message: uploads(checked.problem, { mb: coverMaxMb }) }); return; }
    setProblem(null); setMenu(false); setAdjust({ blob: checked.file, name: checked.file.name, src: URL.createObjectURL(checked.file) });
  }
  async function adjustStored() {
    setMenu(false); setProblem(null);
    try {
      const response = await fetch(bytes!, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const blob = await response.blob();
      setAdjust({ blob, name: label, src: URL.createObjectURL(blob) });
    } catch { setProblem({ message: t("unreadable") }); }
  }
  async function remove() {
    setMenu(false); setProblem(null);
    const failed = await onRemove!();
    if (failed) { setProblem({ message: failed }); return; }
    notify.success(t("removed"), onUndo ? { action: { label: t("undo"), onClick: () => void onUndo() } } : undefined);
  }

  const options = <div className="flex flex-col">
    <button type="button" className={phoneSheetOption} onClick={() => input.current?.click()}><Upload aria-hidden="true" />{t("upload")}</button>
    {onLibrary && <button type="button" className={phoneSheetOption} onClick={() => { setMenu(false); setLibrary(true); }}><FolderOpen aria-hidden="true" />{t("files")}</button>}
    {filled && bytes && <button type="button" className={phoneSheetOption} onClick={() => void adjustStored()}><CropIcon aria-hidden="true" />{t("adjust")}</button>}
    {filled && onRemove && <button type="button" className={cn(phoneSheetOption, "text-destructive")} onClick={() => void remove()}><Trash2 aria-hidden="true" />{removeLabel ?? t("remove")}</button>}
  </div>;
  const title = t(filled ? "change" : "add", { label });
  const round = shape === "circle";

  return <div className={cn("relative", shape === "cover" ? "w-full" : "size-24 shrink-0", className)} data-image-slot={shape} data-filled={filled || undefined}
    onDragEnter={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }} onDragOver={(event) => event.preventDefault()}
    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
    onDrop={(event) => { event.preventDefault(); setDragging(false); void take(event.dataTransfer.files?.[0]); }}>
    <div style={shape === "cover" ? { aspectRatio: ratio ?? aspects.cover } : undefined} className={cn("relative overflow-hidden bg-muted", shape === "cover" ? "w-full" : "size-24", round ? "rounded-full ring-4 ring-background" : "rounded-xl", dragging && "outline-2 outline-ring")}>
      {filled
        // eslint-disable-next-line @next/next/no-img-element -- a signed redirect from the server, not optimisable
        ? <img src={url!} alt="" onError={onUrlFailed} className="size-full object-cover" />
        : <>{children}<button type="button" disabled={disabled || busy} onClick={() => { if (onLibrary) setMenu(true); else input.current?.click(); }} aria-label={title}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-sm font-medium text-foreground outline-none hover:bg-accent/60 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
          <ImagePlus aria-hidden="true" className="size-5" />{shape === "cover" && title}</button></>}
      {busy && <div role="status" className="absolute inset-0 grid place-content-center justify-items-center gap-1 bg-background/85 text-xs font-medium"><Spinner size="sm" decorative />{progress! > 0 && progress! < 100 ? t("uploading", { percent: progress! }) : t("working")}</div>}
    </div>
    {/* The badge is placed by its own box: a phone button keeps itself `relative` for its 44px target. */}
    {filled && <span className={cn("absolute", shape === "cover" ? "end-2 bottom-2" : "-end-2 -bottom-2")}>
      <Button type="button" variant="secondary" size={pill ? "default" : "icon"} disabled={disabled || busy} onClick={() => setMenu(true)} aria-label={title} data-image-change="" {...(pill ? { "data-round": "" } : {})} className={cn("rounded-full border shadow-soft", pill ? "min-h-11 gap-2 px-4 text-sm font-medium" : "size-11")}><Camera aria-hidden="true" className="size-5" />{pill && title}</Button>
    </span>}
    <input ref={input} type="file" accept={coverAccept} className="sr-only" tabIndex={-1} aria-label={t("upload")} disabled={disabled || busy}
      onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; void take(file); }} />
    {problem && <div role="alert" className={cn("mt-2 flex flex-wrap items-center gap-2 text-sm text-destructive", shape !== "cover" && "w-48")}>{problem.message}
      {problem.retry && <Button type="button" variant="outline" className="min-h-11 text-foreground" onClick={problem.retry}>{t("retry")}</Button>}</div>}

    {phone
      ? <PhoneSheet open={menu} onOpenChange={setMenu}><PhoneSheetContent fit title={title} closeLabel={t("close")}>{options}</PhoneSheetContent></PhoneSheet>
      : <Dialog open={menu} onOpenChange={setMenu}><DialogContent className="sm:max-w-xs" aria-describedby={undefined}><DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>{options}</DialogContent></Dialog>}
    {onLibrary && <FilePicker open={library} onOpenChange={setLibrary} tenantId={tenantId} imagesOnly title={title}
      onPick={async (file) => { setProblem(null); setProgress(100); const failed = await onLibrary(file.id); setProgress(null); return failed ?? undefined; }} />}
    {adjust && <AdjustPicture key={adjust.src} ratio={shape === "cover" ? ratio ?? aspects.cover : aspects[shape]} picture={adjust} shape={shape} phone={phone} onCancel={() => setAdjust(null)}
      // A good start and broken content, or too large for this device: said, rather than an empty window with a button that stays off.
      onError={async () => { const { blob } = adjust; setAdjust(null); setProblem({ message: uploads(await veryLargePicture(blob) ? "tooManyPixels" : "unreadable", { mb: coverMaxMb }) }); }}
      onUse={async (crop) => {
        const chosen = adjust; setAdjust(null);
        try { await send(await croppedFile(chosen.blob, chosen.name, shape === "cover" ? ratio ?? aspects.cover : aspects[shape], crop)); }
        catch { setProblem({ message: await veryLargePicture(chosen.blob) ? uploads("tooManyPixels", { mb: coverMaxMb }) : t("unreadable") }); }
      }} />}
  </div>;
}

/** Move and zoom inside the real shape: drag the picture, or use the three sliders (a keyboard and a screen reader get the same). */
function AdjustPicture({ picture, shape, ratio, phone, onCancel, onError, onUse }: { picture: { src: string }; ratio: number; shape: ImageShape; phone: boolean; onCancel: () => void; /** The browser cannot show the chosen picture. */ onError: () => void; onUse: (crop: Crop) => void }) {
  const t = useTranslations("ImageSlot");
  const [crop, setCrop] = useState<Crop>(startCrop), [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const drag = useRef<{ x: number; y: number; crop: Crop } | null>(null);
  const fingers = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const rect = size ? cropRect(size.w, size.h, ratio, crop) : null;
  const clamp = (value: number) => Math.min(1, Math.max(-1, value));
  const apart = () => { const [a, b] = [...fingers.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  function down(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.current.size === 2) { drag.current = null; pinch.current = { distance: apart(), zoom: crop.zoom }; }
    else drag.current = { x: event.clientX, y: event.clientY, crop };
  }
  function up(event: React.PointerEvent<HTMLDivElement>) { fingers.current.delete(event.pointerId); pinch.current = null; drag.current = null; }
  function move(event: React.PointerEvent<HTMLDivElement>) {
    if (fingers.current.has(event.pointerId)) fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const start = pinch.current;
    if (start && fingers.current.size === 2 && start.distance > 0) { const zoom = Math.min(maxZoom, Math.max(1, start.zoom * apart() / start.distance)); setCrop((value) => ({ ...value, zoom })); return; }
    if (!drag.current || !size || !rect) return;
    const box = event.currentTarget.getBoundingClientRect(), scale = rect.w / box.width;
    const dx = (event.clientX - drag.current.x) * scale, dy = (event.clientY - drag.current.y) * scale;
    const spareX = size.w - rect.w, spareY = size.h - rect.h;
    setCrop({ ...drag.current.crop, x: spareX > 0 ? clamp(drag.current.crop.x - dx / (spareX / 2)) : 0, y: spareY > 0 ? clamp(drag.current.crop.y - dy / (spareY / 2)) : 0 });
  }
  const slider = (name: "zoom" | "x" | "y", min: number, max: number) => <label className={cn("flex min-h-11 items-center gap-3 text-sm", name !== "zoom" && "sr-only focus-within:not-sr-only")}>
    <span className="w-24 shrink-0">{t(name === "zoom" ? "zoom" : name === "x" ? "horizontal" : "vertical")}</span>
    <input type="range" className="h-11 min-w-0 flex-1 accent-primary" min={min} max={max} step={0.01} value={crop[name]} onChange={(event) => setCrop((value) => ({ ...value, [name]: Number(event.target.value) }))} />
  </label>;
  const body = <div className="flex flex-col gap-3" data-image-adjust="">
    <div style={shape === "cover" ? { aspectRatio: ratio } : undefined} className={cn("relative w-full touch-none overflow-hidden bg-muted select-none", shape === "cover" ? "rounded-xl" : cn("mx-auto aspect-square max-w-64", shape === "circle" ? "rounded-full" : "rounded-xl"))}
      onPointerDown={down}
      onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {/* eslint-disable-next-line @next/next/no-img-element -- the chosen file, still on the device */}
      <img src={picture.src} alt="" draggable={false} onLoad={(event) => setSize({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })} onError={onError}
        className="pointer-events-none absolute max-w-none" style={rect && size ? { width: `${size.w / rect.w * 100}%`, height: `${size.h / rect.h * 100}%`, left: `${-rect.x / rect.w * 100}%`, top: `${-rect.y / rect.h * 100}%` } : { opacity: 0 }} />
    </div>
    {slider("zoom", 1, maxZoom)}{slider("x", -1, 1)}{slider("y", -1, 1)}
    <div className="flex gap-2">
      <Button type="button" variant="outline" className="h-12 flex-1 rounded-full" onClick={onCancel}>{t("cancel")}</Button>
      <Button type="button" className="h-12 flex-1 rounded-full" disabled={!size} onClick={() => onUse(crop)}>{t("use")}</Button>
    </div>
  </div>;
  return phone
    ? <PhoneSheet open onOpenChange={(open) => { if (!open) onCancel(); }}><PhoneSheetContent fit title={t("adjustTitle")} closeLabel={t("close")} className="overflow-y-auto" tabIndex={-1} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}>{body}</PhoneSheetContent></PhoneSheet>
    : <Dialog open onOpenChange={(open) => { if (!open) onCancel(); }}><DialogContent className="sm:max-w-lg" aria-describedby={undefined}><DialogHeader><DialogTitle>{t("adjustTitle")}</DialogTitle></DialogHeader>{body}</DialogContent></Dialog>;
}
