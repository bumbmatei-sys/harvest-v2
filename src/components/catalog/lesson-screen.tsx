/** Harvest-owned: one lesson on a phone as a full screen (the drawing in docs/design/reference/courses): video on top, the title typed straight in, the text as the page itself, then what learners get. No kit code; composed from the shared phone header, drawer, colour tiles and Docs writing surface. */
"use client";
import "@/components/docs/docs-prose.css";
import dynamic from "next/dynamic";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, BookOpen, Check, ChevronRight, Clock, Copy, Ellipsis, Eye, FileText, Link2, ListOrdered, Paperclip, Play, Plus, Trash2, X } from "lucide-react";
import { BuilderHeader, builderMainButton } from "@/components/builder/builder-phone";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { CatalogFilePicker } from "@/components/catalog/catalog-file-picker";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { CalmCover } from "@/components/cards/calm-cover";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { fileSize, sizeSymbol, maxLessonAttachments, maxScripture, outlinePoints, validOutline, type CatalogFile, type LessonForm } from "@/lib/catalog";
import { parseVideoLink } from "@/lib/lesson-video";
import { refusedLessonLink, type DocContent } from "@/lib/docs";
import type { RichDoc } from "@/lib/rich-text";
import type { PhoneTone } from "@/lib/phone-apps";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

const LessonTextEditor = dynamic(() => import("@/components/catalog/lesson-text-editor"), { ssr: false, loading: () => <div className="min-h-32" aria-busy="true" /> });

export type LessonScreenProps = {
  tenantId: string; /** A published course: the button that saves the changes. */ onSaveChanges: (() => void) | null; saveBusy: boolean; lesson: LessonForm; number: number; /** The course's word for a lesson. */ word: string; video: boolean; disabled: boolean; savedNote: string;
  files: CatalogFile[]; onFiles: (files: CatalogFile[]) => void; alerts: React.ReactNode;
  patch: (change: Partial<LessonForm>) => void; /** Adds an upload to this lesson as it is when the upload ends. */ onAddFile?: (lessonKey: string, fileId: string, name: string) => void; onBack: () => void;
  onMove: (by: -1 | 1) => void; canUp: boolean; canDown: boolean; onDuplicate: () => void; /** Removes it and returns what puts it back. */ onRemove: () => () => void; /** Set when removing loses people's progress: asks first instead. */ askRemove: (() => void) | null;
  /** A computer layout places the parts itself: the ••• menu, the lesson's fields, and the learner preview's opener. */
  /** Counts undos and redos: the writing field takes its text only when it opens, so it opens again. */ revision?: number;
  frame?: (parts: { menu: React.ReactNode; body: React.ReactNode; preview: () => void; title: string }) => React.ReactNode;
};

/** The drawing's solid play mark. */
const SolidPlay = ((props) => <Play {...props} fill="currentColor" />) as typeof Play;

/** A row of the settings card. */
function Setting({ icon: Icon, tone, title, meta, onClick, children }: { icon: typeof BookOpen; tone: PhoneTone; title: string; meta?: string; onClick?: () => void; children?: React.ReactNode }) {
  const body = <><AppTile app={{ icon: Icon, tone }} className="size-9" /><span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{title}</span>
    {meta && <span className="block truncate text-xs text-muted-foreground">{meta}</span>}</span></>;
  return <li className="flex min-h-15 items-center gap-3 border-b border-[var(--hv-row-line)] last:border-b-0">
    {onClick ? <button type="button" onClick={onClick} className="flex min-h-15 min-w-0 flex-1 items-center gap-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{body}<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></button> : body}
    {children}
  </li>;
}

export function LessonScreen({ onSaveChanges, saveBusy, tenantId, lesson, number, word, video: videoLesson, disabled, savedNote, files, onFiles, alerts, patch, onAddFile, onBack, onMove, canUp, canDown, onDuplicate, onRemove, askRemove, frame, revision = 0 }: LessonScreenProps) {
  const t = useTranslations("Catalog.lessonScreen"), l = useTranslations("Catalog.lessons"), a = useTranslations("Catalog.attachments"), b = useTranslations("Catalog.builder"), format = useFormatter();
  const [sheet, setSheet] = useState<"files" | "scripture" | "outline" | "preview" | "length" | null>(null), [linking, setLinking] = useState(false);
  const badLink = refusedLessonLink(lesson.body), video = parseVideoLink(lesson.videoUrl), badVideo = lesson.videoUrl.trim() !== "" && !video, badOutline = !validOutline(lesson.outline);
  const showVideo = videoLesson || lesson.videoUrl !== "" || linking;
  const byId = new Map(files.map((file) => [file.id, file]));
  const chosen = lesson.attachmentFileIds.map((id) => byId.get(id)).filter((file): file is CatalogFile => Boolean(file));
  const size = (file: CatalogFile) => { const { value, unit } = fileSize(file.size); return `${format.number(value)} ${sizeSymbol[unit]}`; };
  // A lesson with no title yet reads as new, and is not saved until it has one.
  const untitled = lesson.title.trim() === "";
  const header = untitled ? t("new", { label: word.toLocaleLowerCase() }) : t("header", { label: word, number }), titleLabel = t("title", { label: word });
  const card = "overflow-hidden rounded-2xl border bg-card px-3 shadow-soft";
  // A link that cannot be used stays in its field, to be corrected.
  const entering = linking || badVideo, askingLink = entering || !video;

  const menu = !disabled ? <>
        {/* While the writing bar is up it covers the dock, so Save moves up here. */}
        {onSaveChanges && <PhoneRoundButton label={b("saveChanges")} disabled={saveBusy} onClick={onSaveChanges} onMouseDown={(event) => event.preventDefault()} data-lesson-save-top=""
          className="hidden! [:root:has([data-docs-keyboard-bar])_&]:inline-flex!"><Check aria-hidden="true" className="size-5" /></PhoneRoundButton>}
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52" sheetTitle={t("more")}>
            {video && <DropdownMenuItem className="min-h-11" onSelect={() => setLinking(true)}><Link2 aria-hidden="true" />{t("changeLink")}</DropdownMenuItem>}
            {!showVideo && <DropdownMenuItem className="min-h-11" onSelect={() => setLinking(true)}><Play aria-hidden="true" />{l("addVideo")}</DropdownMenuItem>}
            <DropdownMenuItem className="min-h-11" onSelect={() => setSheet("length")}><Clock aria-hidden="true" />{t("length")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={!canUp} onSelect={() => onMove(-1)}><ArrowUp aria-hidden="true" />{t("moveUp")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" disabled={!canDown} onSelect={() => onMove(1)}><ArrowDown aria-hidden="true" />{t("moveDown")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onSelect={onDuplicate}><Copy aria-hidden="true" />{t("duplicate")}</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" className="min-h-11" onSelect={() => { if (askRemove) { askRemove(); return; } const undo = onRemove(); notify.success(t("removed"), { action: { label: t("undo"), onClick: undo } }); }}><Trash2 aria-hidden="true" />{t("remove")}</DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu></> : undefined;
  const body = <>
    {/* A computer layout shows the alerts once, above its columns. */}
    {!frame && alerts}

    {/* A computer draws the video and the text as one card; a phone as the page itself. */}
    <div className={frame ? "flex flex-col gap-3 overflow-hidden rounded-2xl border bg-card pb-3 shadow-soft [&_[data-lesson-video]>div]:rounded-none [&>div:last-child]:px-3" : "contents"}>
    {showVideo && <div data-lesson-video="">
      {video && !entering ? <div className="relative [&_iframe]:size-full [&>div]:rounded-2xl" data-lesson-preview="">{frame
            // A computer shows the cover with a play mark; the outside player loads only after a tap.
            ? <><LessonVideoPlayer key={lesson.videoUrl} video={video} title={lesson.title} quiet art={<CalmCover seed={lesson.title || "lesson"} />} />
              {!disabled && <Button type="button" variant="secondary" data-round="" data-lesson-change-video="" className="absolute end-2.5 bottom-2.5 min-h-11 rounded-full bg-card px-4 font-semibold shadow-soft" onClick={() => setLinking(true)}>{t("changeVideo")}</Button>}</>
            : <LessonVideoPlayer key={lesson.videoUrl} video={video} title={lesson.title} opened />}
          {lesson.durationMinutes ? <span className={cn("pointer-events-none absolute bottom-2.5 rounded-lg bg-background/80 px-2 py-0.5 text-xs font-semibold", frame && !disabled ? "start-2.5" : "end-2.5")} data-lesson-length="">{t("minutes", { minutes: lesson.durationMinutes })}</span> : null}</div>
        : <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-2xl bg-[color-mix(in_srgb,var(--hv-tile-rose)_18%,var(--card))] p-4">
          <AppTile app={{ icon: SolidPlay, tone: "rose" }} className="size-14 rounded-full" />
          <span className="text-sm font-semibold">{t("addVideo")}</span>
          {askingLink && !entering && <Button type="button" variant="secondary" className="min-h-11 rounded-full bg-card shadow-soft" disabled={disabled} onClick={() => setLinking(true)}>{t("pasteLink")}</Button>}
          {entering && <Field data-invalid={badVideo || undefined} className="w-full">
            <FieldLabel htmlFor="lesson-video-link" className="sr-only">{l("video")}</FieldLabel>
            <Input id="lesson-video-link" type="url" inputMode="url" dir="ltr" autoFocus={linking} className="min-h-11 bg-card" value={lesson.videoUrl} maxLength={2048} placeholder={l("videoPlaceholder")}
              aria-invalid={badVideo || undefined} aria-describedby={badVideo ? "lesson-video-error" : undefined}
              onChange={(event) => { setLinking(!parseVideoLink(event.target.value)); patch({ videoUrl: event.target.value }); }} />
            {badVideo && <FieldError id="lesson-video-error">{l("videoInvalid")}</FieldError>}
          </Field>}
        </div>}
    </div>}

    {/* The text sits right under its title, one page. */}
    <div className="flex flex-col gap-1">
    <textarea aria-label={titleLabel} rows={1} value={lesson.title} maxLength={120} disabled={disabled} placeholder={titleLabel} data-lesson-title=""
      className="field-sizing-content min-h-11 w-full resize-none rounded-md bg-transparent px-1 text-[27px] leading-tight font-bold tracking-tight outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onChange={(event) => patch({ title: event.target.value.replace(/\n/g, " ") })} />

    <div className={cn(frame && "[&:not(:focus-within)_[data-docs-toolbar-bar]]:hidden [&_.docs-prose]:!mx-0 [&_.docs-prose]:!max-w-none [&_.docs-prose]:!px-0 [&_.ProseMirror]:!px-0 [&_[data-docs-scroll]>div>div]:!ps-0 [&_[data-block-handles]]:hidden", "[&_.docs-prose]:!min-h-24 [&_.docs-prose]:!text-[17px] [&_[data-docs-scroll]>div>div]:!mt-0 [&_[data-docs-keyboard-bar]]:!inset-x-3 [&_[data-docs-keyboard-bar]]:mb-3 [&_[data-docs-keyboard-bar]]:overflow-hidden [&_[data-docs-keyboard-bar]]:rounded-full [&_[data-docs-keyboard-bar]]:border [&_[data-docs-toolbar=keyboard]]:pe-8 [&_[data-docs-toolbar=keyboard]]:[mask-image:linear-gradient(to_right,black_calc(100%_-_32px),transparent)]")} data-lesson-writing="">
      {badLink !== null && <p role="alert" className="px-1 text-xs break-all text-destructive" data-lesson-bad-link="">{l("linkRefused", { link: badLink.slice(0, 120) })}</p>}
      <LessonTextEditor key={revision} value={lesson.body as DocContent} label={t("write")} placeholder={t("placeholder")} disabled={disabled} flush shortBar onChange={(body) => patch({ body: body as unknown as RichDoc })} />
    </div>
    </div>

    </div>

    <ul className={card} data-lesson-settings="">
      <Setting icon={Eye} tone="green" title={t("visible")}>
        <Switch checked={lesson.published} disabled={disabled} onCheckedChange={(published) => patch({ published })} aria-label={t("visible")} />
      </Setting>
      {chosen.map((file) => <Setting key={file.id} icon={Paperclip} tone="gold" title={file.name} meta={size(file)}>
        {!disabled && (frame ? <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("fileActions", { name: file.name })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44" sheetTitle={file.name}><DropdownMenuItem className="min-h-11" onSelect={() => patch({ attachmentFileIds: lesson.attachmentFileIds.filter((id) => id !== file.id) })}><Trash2 aria-hidden="true" />{a("remove", { name: file.name })}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
          : <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={a("remove", { name: file.name })}
            onClick={() => patch({ attachmentFileIds: lesson.attachmentFileIds.filter((id) => id !== file.id) })}><X aria-hidden="true" /></Button>)}
      </Setting>)}
      <Setting icon={BookOpen} tone="indigo" title={l("scripture")} meta={lesson.scripture.trim() || undefined} onClick={() => setSheet("scripture")} />
      <Setting icon={ListOrdered} tone="teal" title={l("outline")} meta={outlinePoints(lesson.outline)?.join(" · ")} onClick={() => setSheet("outline")} />
      {!disabled && <li><button type="button" onClick={() => setSheet("files")} disabled={lesson.attachmentFileIds.length >= maxLessonAttachments} data-lesson-add-file=""
        className="flex min-h-13 w-full items-center gap-3 text-[15px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45"><Plus aria-hidden="true" className="size-5" />{b("addFile")}</button></li>}
    </ul>

  </>;
  const sheets = <>
    <PhoneSheet open={sheet === "files"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      <PhoneSheetContent title={a("title")} closeLabel={b("close")} className="h-[85dvh] overflow-y-auto">
        <CatalogFilePicker tenantId={tenantId} value={lesson.attachmentFileIds} onChange={(next) => patch({ attachmentFileIds: next })} onAdd={onAddFile && ((id, name) => onAddFile(lesson.key, id, name))} files={files} onFiles={onFiles} disabled={disabled}
          chosenLabel={a("chosen")} limit={maxLessonAttachments} />
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={sheet === "scripture"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      <PhoneSheetContent title={l("scripture")} closeLabel={b("close")} className="overflow-y-auto">
        <Textarea aria-label={l("scripture")} rows={5} value={lesson.scripture} maxLength={maxScripture} disabled={disabled} placeholder={l("scripturePlaceholder")} onChange={(event) => patch({ scripture: event.target.value })} />
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={sheet === "outline"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      <PhoneSheetContent title={l("outline")} closeLabel={b("close")} className="overflow-y-auto">
        <Field data-invalid={badOutline || undefined}>
          <FieldLabel htmlFor="lesson-outline" className="sr-only">{l("outline")}</FieldLabel>
          <Textarea id="lesson-outline" rows={6} value={lesson.outline} disabled={disabled} placeholder={l("outlinePlaceholder")} aria-invalid={badOutline || undefined}
            aria-describedby={badOutline ? "lesson-outline-error" : undefined} onChange={(event) => patch({ outline: event.target.value })} />
          {badOutline && <FieldError id="lesson-outline-error">{l("outlineInvalid")}</FieldError>}
        </Field>
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={sheet === "length"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      <PhoneSheetContent title={t("length")} closeLabel={b("close")} fit>
        <Field>
          <FieldLabel htmlFor="lesson-length">{t("lengthMinutes")}</FieldLabel>
          <Input id="lesson-length" type="number" inputMode="numeric" min={1} max={1440} className="min-h-11" disabled={disabled} value={lesson.durationMinutes ?? ""}
            onChange={(event) => { const minutes = Math.floor(Number(event.target.value)); patch({ durationMinutes: minutes >= 1 ? Math.min(1440, minutes) : null }); }} />
        </Field>
      </PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={sheet === "preview"} onOpenChange={(open) => { if (!open) setSheet(null); }}>
      <PhoneSheetContent title={t("preview")} closeLabel={b("close")} className="h-[92dvh] overflow-y-auto">
        <div className="flex flex-col gap-4" data-lesson-learner-preview="">
          <p className="text-xs text-muted-foreground">{t("previewNote")}</p>
          {video && <LessonVideoPlayer video={video} title={lesson.title} />}
          <h2 className="text-2xl font-bold break-words">{lesson.title || titleLabel}</h2>
          {lesson.scripture.trim() && <p className="whitespace-pre-line rounded-xl border-s-4 border-primary bg-card px-4 py-3 shadow-soft">{lesson.scripture}</p>}
          <RichTextView doc={lesson.body} format="doc" />
          {outlinePoints(lesson.outline) && <ol className="list-decimal ps-6 text-sm">{outlinePoints(lesson.outline)!.map((point, at) => <li key={at}>{point}</li>)}</ol>}
          {chosen.length > 0 && <ul className="flex flex-col gap-1 text-sm">{chosen.map((file) => <li key={file.id} className="flex items-center gap-2"><FileText aria-hidden="true" className="size-4 text-muted-foreground" /><span className="break-all">{file.name}</span></li>)}</ul>}
        </div>
      </PhoneSheetContent>
    </PhoneSheet>
  </>;

  if (frame) return <div data-lesson-screen="">{frame({ menu, body, preview: () => setSheet("preview"), title: header })}{sheets}</div>;

  return <div className={cn("flex min-w-0 flex-col gap-4", onSaveChanges && "pb-28")} data-builder-screen="" data-tablet-screen="editor" data-lesson-screen="">
    <BuilderHeader title={header} savedNote={savedNote} onBack={onBack} onPreview={() => setSheet("preview")}
      menu={menu} />
    {body}
    {onSaveChanges && <div className="fixed inset-x-0 bottom-0 z-20 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] [:root:has([data-docs-keyboard-bar])_&]:hidden">
      <Button type="button" className={builderMainButton} disabled={saveBusy} onClick={onSaveChanges} data-lesson-save="" data-round="">{b("saveChanges")}</Button></div>}
    {sheets}
  </div>;
}
