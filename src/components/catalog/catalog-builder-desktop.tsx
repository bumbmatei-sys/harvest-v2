/** Harvest-owned: a course on a computer, as drawn in docs/design/reference/courses: the builder's rows and drawers on the left, the learner's view beside them, and a lesson between the two when one is open. No kit code; composed from the shared builder parts, image slot and preview card (notes in docs/ui-sources.md). */
"use client";
import { ShownName } from "./shown-name";
import { useState, type ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Archive, ArrowLeft, Camera, ChevronRight, Ellipsis, ExternalLink, Eye, FolderOpen, Trash2, Upload, Paperclip, Play, Plus, Redo2, Save, Type, Undo2, AlignLeft, type LucideIcon } from "lucide-react";
import { BuilderRows, builderFields, builderMainButton, type BuilderSection } from "@/components/builder/builder-phone";
import { PreviewCard } from "@/components/builder/preview-card";
import { CalmCover } from "@/components/cards/calm-cover";
import { fileLooks, useCatalogCover, useCatalogLessons, useCatalogSections, useCatalogUpload, type CatalogBuilderProps } from "@/components/catalog/catalog-builder-phone";
import { AuthorAvatar } from "@/components/catalog/author-panel";
import { ImageSlot } from "@/components/image-slot";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { fileSize, maxFiles, move, publicPath, sizeSymbol, type CatalogFile, type LessonForm } from "@/lib/catalog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { PhoneTone } from "@/lib/phone-apps";
import { joinParts } from "@/lib/social/join";
import { cn } from "@/lib/utils";
import { UpLink } from "@/components/shared/up-link";

/** The drawing's solid play mark. */
const SolidPlay = ((props) => <Play {...props} fill="currentColor" />) as LucideIcon;
const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const pill = "h-11 rounded-full px-5 font-semibold";

export type CatalogDesktopProps = Omit<CatalogBuilderProps, "preview" | "library" | "onCreate"> & {
  library?: ReactNode;
  /** Who the public page would name. */ by: string | null;
  /** A new one: saves it, with a first lesson when one is asked for. */ onCreate: (lesson?: "video" | "text") => void;
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  salesWritten: boolean;
  /** The open lesson's own parts (lesson-screen.tsx). */
  open?: { key: string; title: string; menu: ReactNode; body: ReactNode; preview: () => void; onBack: () => void };
};

/** One setting: its tile, name, what it is now, and a chevron. */
function SettingRow({ section, value, onOpen }: { section: BuilderSection; value?: string; onOpen: () => void }) {
  return <li className="border-b border-[var(--hv-row-line)] last:border-b-0">
    <button type="button" onClick={onOpen} data-builder-section={section.id} className="flex min-h-14 w-full items-center gap-3 px-3.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
      <AppTile app={{ icon: section.icon, tone: section.tone }} className="size-9" />
      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{section.title}</span>
      {(value ?? section.meta) && <span className="max-w-40 truncate text-sm text-muted-foreground">{value ?? section.meta}</span>}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </button>
  </li>;
}

export function CatalogBuilderDesktop(props: CatalogDesktopProps) {
  const { kind, form, item, editable, dirty, busy, set, history, open } = props, course = kind === "course";
  const t = useTranslations("Catalog.editor"), b = useTranslations("Catalog.builder"), shared = useTranslations("Catalog"), app = useTranslations("ComponentsAppShell");
  const [panel, setPanel] = useState<string | null>(null), [previewing, setPreviewing] = useState(false), [publishing, setPublishing] = useState(false), [adding, setAdding] = useState(false), [goneUrl, setGoneUrl] = useState<string | null>(null);
  const published = item?.state === "published";
  const covers = useCatalogCover({ ...props, item });
  const lessons = useCatalogLessons(props);
  const { input: fileInput, upload, pick, uploadError } = useCatalogUpload(props, covers.refresh), [library, setLibrary] = useState(false), [fileOpen, setFileOpen] = useState<string | null>(null), format = useFormatter();
  const chosen = form.fileIds.flatMap((id) => props.files.find((file) => file.id === id) ?? []);
  const size = (file: CatalogFile) => { const { value, unit } = fileSize(file.size); return `${format.number(value)} ${sizeSymbol[unit]}`; };
  const fileRows = chosen.map((file) => ({ id: file.id, label: form.fileTitles[file.id]?.trim() || file.name, summary: size(file), hidden: false, problem: file.status !== "ready", ...fileLooks(file.mime) }));
  const moveFile = (id: string, by: number) => { const at = form.fileIds.indexOf(id); set("fileIds", move(form.fileIds, at, at + by)); };
  const sections = useCatalogSections({ ...props, preview: null });
  const byId = (id: string) => sections.find((section) => section.id === id);
  const shown = form.lessons.filter((lesson) => lesson.published);
  const minutes = shown.reduce((sum, lesson) => sum + lessons.length(lesson), 0);
  const at = open ? form.lessons.findIndex((lesson) => lesson.key === open.key) : -1;
  const lesson: LessonForm | undefined = form.lessons[at];
  const title = form.title.trim() || b(course ? "newCourse" : "newProduct");
  const addLesson = (video: boolean) => { setAdding(false); if (item) lessons.addOne(video); else props.onCreate(video ? "video" : "text"); };
  const full = !editable, locked = !editable || (busy && !item);

  const menu = open ? open.menu : <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56" sheetTitle={t("moreActions")}>
      {editable && dirty && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={props.onSave}><Save aria-hidden="true" />{t("saveDraft")}</DropdownMenuItem>}
      <DropdownMenuItem className="min-h-11" onSelect={() => setPanel("details")}><Type aria-hidden="true" />{b("details")}</DropdownMenuItem>
      {(["structure", "progress"] as const).map((id) => { const section = item && byId(id); return section ? <DropdownMenuItem key={id} className="min-h-11" onSelect={() => setPanel(id)}><section.icon aria-hidden="true" />{section.title}</DropdownMenuItem> : null; })}
      {published && <DropdownMenuItem asChild className="min-h-11"><a href={publicPath(kind, form.slug)} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("openPage")}</a></DropdownMenuItem>}
      {published && editable && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={props.onUnpublish}><Undo2 aria-hidden="true" />{t("unpublish")}</DropdownMenuItem>}
      {item && editable && <DropdownMenuItem variant="destructive" className="min-h-11" disabled={busy} onSelect={props.onArchive}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>;

  const cover = (seed: string, className: string) => (covers.url && covers.url !== goneUrl
    // eslint-disable-next-line @next/next/no-img-element -- the owner's own picture, through our address
    ? <img src={covers.url} alt="" onError={() => setGoneUrl(covers.url)} className={cn("block w-full object-cover", className)} />
    : <span className={cn("block w-full", className, item ? "" : "bg-muted")}>{item && <CalmCover seed={seed} className="h-full" />}</span>);
  const tile = (row: LessonForm) => (lessons.isVideo(row) ? { icon: SolidPlay, tone: "rose" as PhoneTone } : { icon: AlignLeft, tone: "blue" as PhoneTone });

  // The drawn card is as tall as the window leaves under the two headers (about 20px free below), with the learner's button at its foot.
  const tall = (framed: boolean) => (framed ? "h-[min(46.625rem,calc(100dvh-12.25rem))]" : undefined);
  const action = (label: string) => (item ? <span className="grid min-h-12 place-items-center rounded-full bg-primary font-semibold text-primary-foreground">{label}</span>
    : <Button type="button" disabled data-round="" className="h-12 w-full rounded-full font-semibold">{label}</Button>);
  const downloadPreview = (framed: boolean) => <PreviewCard framed={framed} className={tall(framed)} footer={action(shared("previewGet"))} data-course-preview="download" cover={cover(form.slug || kind, "h-48")} chip={item ? shared("free") : undefined}>
    <h2 className={cn("text-xl font-bold tracking-tight break-words", !form.title.trim() && "text-muted-foreground")}>{form.title.trim() || b("productTitlePlaceholder")}</h2>
    {props.by !== null && <p className="text-sm text-muted-foreground break-words" data-preview-by="">{shared("by", { host: props.by })}</p>}
    {form.summary.trim() && <p className="text-sm break-words">{form.summary}</p>}
    {chosen.length > 0 && <><h3 className="text-sm font-bold">{b("files")}</h3><ul className={card}>{chosen.map((file) => <li key={file.id} className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 last:border-b-0">
      <AppTile app={fileLooks(file.mime)} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{file.name}</span><span className="block text-xs text-muted-foreground">{size(file)}</span></span></li>)}</ul></>}
  </PreviewCard>;
  /** What a learner sees: the course, or the open lesson. */
  const preview = (framed: boolean) => !course ? downloadPreview(framed) : lesson ? <PreviewCard framed={framed} className={tall(framed)} footer={action(b("completeLesson"))} data-course-preview="lesson" cover={<span className="relative block">{cover(form.slug || kind, "h-48")}
    {lessons.isVideo(lesson) && <span aria-hidden="true" data-preview-play="" className="absolute inset-0 m-auto grid size-16 place-items-center rounded-full bg-foreground/60 text-background"><Play className="size-6" fill="currentColor" /></span>}</span>}>
    <p className="text-sm text-muted-foreground">{b("lessonOf", { number: Math.max(1, shown.findIndex((row) => row.key === lesson.key) + 1), total: Math.max(1, shown.length) })}</p>
    <h2 className="text-xl font-bold break-words">{lesson.title || lessons.lessonName}</h2>
    <div className="min-w-0 text-sm break-words"><RichTextView doc={lesson.body} format="doc" /></div>
    {lesson.attachmentFileIds.map((id) => props.files.find((file) => file.id === id)).map((file) => file && <p key={file.id} className={cn(card, "flex min-h-13 items-center gap-3 px-3 text-sm font-semibold")}>
      <AppTile app={{ icon: Paperclip, tone: "gold" }} className="size-8" /><span className="min-w-0 truncate">{file.name}</span></p>)}
  </PreviewCard> : <PreviewCard framed={framed} className={tall(framed)} footer={action(b("startFree"))} data-course-preview="course" cover={cover(form.slug || kind, "h-48")} chip={item ? shared("free") : undefined}>
    <h2 className={cn("text-xl font-bold tracking-tight break-words", !form.title.trim() && "text-muted-foreground")}>{form.title.trim() || b("courseTitlePlaceholder")}</h2>
    {props.by !== null && <p className="text-sm text-muted-foreground break-words" data-preview-by="">{b("courseBy", { name: props.by })}</p>}
    {shown.length > 0 && <dl className="grid grid-cols-2 gap-2 text-center">
      <div className={cn(card, "flex flex-col-reverse p-2")}><dt className="text-xs text-muted-foreground">{b("lessonsFact", { count: shown.length })}</dt><dd className="font-bold">{shown.length}</dd></div>
      {minutes > 0 && <div className={cn(card, "flex flex-col-reverse p-2")}><dt className="text-xs text-muted-foreground">{b("totalFact")}</dt><dd className="font-bold">{b("minutesShort", { minutes })}</dd></div>}
    </dl>}
    {form.summary.trim() && <p className="text-sm break-words">{form.summary}</p>}
    {shown.length > 0 && <><h3 className="text-sm font-bold">{b("lessons")}</h3><ul className={card}>{shown.map((row) => <li key={row.key} className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 last:border-b-0">
      <AppTile app={tile(row)} className="size-8" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{row.title || lessons.lessonName}</span><span className="block truncate text-xs text-muted-foreground">{lessons.kindLine(row)}</span></span></li>)}</ul></>}
  </PreviewCard>;

  const rows = <div className={card}>
    <BuilderRows label={b("lessons")} items={lessons.rows} selected={open?.key} onOpen={(id) => props.onOpenLesson?.(id)} onMove={lessons.moveBy} />
    {editable && (form.lessons.length === 0 ? [true, false].map((video) => <button key={String(video)} type="button" onClick={() => addLesson(video)} disabled={busy} data-course-add={video ? "video" : "text"}
      className="flex min-h-13 w-full items-center gap-3 border-b border-[var(--hv-row-line)] px-4 text-start text-sm font-semibold text-primary outline-none last:border-b-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
      <Plus aria-hidden="true" className="size-5" />{b(video ? "addVideoLesson" : "addTextLesson", { label: lessons.lessonWord })}</button>)
      : <DropdownMenu open={adding} onOpenChange={setAdding}><DropdownMenuTrigger asChild><button type="button" data-builder-add="" disabled={full}
          className="flex min-h-13 w-full items-center gap-3 border-t border-[var(--hv-row-line)] px-4 text-start text-sm font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
          <Plus aria-hidden="true" className="size-5" />{b("addLesson", { label: lessons.lessonWord })}</button></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56" sheetTitle={b("addLesson", { label: lessons.lessonWord })}>
          <DropdownMenuItem className="min-h-11" onSelect={() => addLesson(true)}><Play aria-hidden="true" />{b("videoLesson", { label: lessons.lessonWord })}</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" onSelect={() => addLesson(false)}><AlignLeft aria-hidden="true" />{b("textLesson", { label: lessons.lessonWord })}</DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>)}
  </div>;

  const fileList = <div className={card}>
    <BuilderRows label={b("files")} items={fileRows} onOpen={setFileOpen} onMove={moveFile} />
    {editable && <DropdownMenu><DropdownMenuTrigger asChild><button type="button" data-builder-add="" disabled={form.fileIds.length >= maxFiles}
        className="flex min-h-13 w-full items-center gap-3 border-t border-[var(--hv-row-line)] px-4 text-start text-sm font-semibold text-primary outline-none first:border-t-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <Plus aria-hidden="true" className="size-5" />{b("addFile")}</button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56" sheetTitle={b("addFile")}>
        <DropdownMenuItem className="min-h-11" onSelect={() => pick(null)}><Upload aria-hidden="true" />{b("upload")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" onSelect={() => setLibrary(true)}><FolderOpen aria-hidden="true" />{b("fromFiles")}</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu>}
  </div>;

  const settings = (ids: string[]) => { const found = ids.map(byId).filter((section): section is BuilderSection => Boolean(section)); return found.length > 0 && <ul className={card}>{found.map((section) => <SettingRow key={section.id} section={section}
    value={section.id === "sales" ? b(props.salesWritten ? "written" : "notWritten") : undefined} onOpen={() => setPanel(section.id)} />)}</ul>; };

  const column = <div className="flex min-w-0 flex-col gap-3">
    <section aria-label={b("header")} className={card} data-builder-header="">
      {item ? <ImageSlot ratio={2.4} pill shape="cover" label={b("cover")} tenantId={props.tenantId} disabled={!editable} {...covers.slot} className="rounded-none">
        <CalmCover seed={form.slug || kind} className={cn("absolute inset-0 [&+button]:m-auto [&+button]:inset-0 [&+button]:h-fit [&+button]:w-fit [&+button]:rounded-full [&+button]:bg-background/85 [&+button]:px-4 [&+button]:py-2", props.readerOnly && "[&+button]:hidden")} /></ImageSlot>
        : <button type="button" onClick={() => props.onCreate()} disabled={busy} data-course-add-cover="" className="flex h-36 w-full flex-col items-center justify-center gap-2 bg-muted text-sm font-semibold text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
          <Camera aria-hidden="true" className="size-5" />{b("addCover")}</button>}
      <div className="grid gap-1 p-3">
        <input id="builder-title" aria-label={t("fields.title")} placeholder={b(course ? "courseTitlePlaceholder" : "productTitlePlaceholder")} value={form.title} maxLength={120} disabled={locked} onChange={(event) => props.onTitle(event.target.value)}
          className="min-h-11 w-full min-w-0 rounded-md bg-transparent px-1 text-2xl font-bold tracking-tight outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        <textarea id="builder-summary" aria-label={t("fields.summaryOptional")} placeholder={props.readerOnly ? "" : b(course ? "summaryPlaceholder" : "productSummaryPlaceholder")} value={form.summary} maxLength={2000} rows={1} disabled={locked} onChange={(event) => set("summary", event.target.value)}
          className="field-sizing-content min-h-11 w-full min-w-0 resize-none rounded-md bg-transparent px-1 py-2 text-base text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" />
      </div>
    </section>
    {item && <div className={card}><button type="button" onClick={() => setPanel("author")} data-builder-author="" aria-busy={props.authorRow.loading || undefined} aria-label={props.authorRow.loading ? props.authorRow.name : undefined} className="flex min-h-15 w-full items-center gap-3 px-3.5 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
      {props.authorRow.loading ? <Skeleton className="h-10 min-w-0 flex-1" /> : <><AuthorAvatar name={props.authorRow.name} userId={props.authorRow.userId} />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{props.authorRow.name}</span><span className="block truncate text-xs text-muted-foreground">{props.authorRow.line}</span></span></>}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></button></div>}
    {!props.readerOnly && <><h2 className="px-1 pt-1 text-sm font-bold">{b(course ? "lessons" : "files")}</h2>
    {course ? rows : fileList}</>}
    {settings(item ? ["access", "sales", "discover"] : ["access"])}
    {uploadError && <Alert variant="destructive" role="alert"><AlertDescription>{uploadError}</AlertDescription></Alert>}
    {item && settings(["linked", "next"])}
  </div>;

  const drawer = panel ? byId(panel) : undefined;
  return <div className="flex min-w-0 flex-col gap-4 pb-6" data-builder-screen="" data-course-builder="">
    <header className="sticky top-0 z-20 -mx-4 -mt-4 flex items-center gap-2 bg-background px-4 py-3 xl:px-6">
      {open ? <PhoneRoundButton label={b("back")} onClick={open.onBack}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></PhoneRoundButton>
        : <PhoneRoundButton asChild label={b("back")}><UpLink href={props.backHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>}
      <div className="min-w-0 flex-1 ps-1">
        <h1 className="truncate text-base font-semibold">{open ? lesson?.title || open.title : title}</h1>
        <p className="truncate text-xs text-muted-foreground" role="status">{open ? joinParts([open.title, props.savedNote]) : item ? <>{props.status} {props.savedNote}</> : shared("states.draft")}</p>
      </div>
      {editable && <><PhoneRoundButton label={b("undo")} disabled={!history.canUndo} onClick={history.undo}><Undo2 aria-hidden="true" className="size-5" /></PhoneRoundButton>
        <PhoneRoundButton label={b("redo")} disabled={!history.canRedo} onClick={history.redo}><Redo2 aria-hidden="true" className="size-5" /></PhoneRoundButton></>}
      {menu}
      <Button type="button" variant="outline" className={pill} data-round="" data-course-preview-open="" onClick={() => (open ? open.preview() : setPreviewing(true))}><Eye aria-hidden="true" />{t("preview")}</Button>
      {editable && <Button type="button" className={pill} data-round="" data-builder-publish="" disabled={busy || (published && !dirty)}
        onClick={() => { if (published) props.onSave(); else setPublishing(true); }}>{published ? (dirty ? b("saveChanges") : b("published")) : course ? b("publishCourse") : t("publish")}</Button>}
    </header>
    {props.alerts}
    {/* The learner's view only where about 300px is left for it; otherwise it is behind "Preview". */}
    <div className="@container min-w-0"><div className={cn("grid min-w-0 gap-6", open ? "grid-cols-[minmax(0,15rem)_minmax(0,1fr)] @[63rem]:grid-cols-[minmax(0,15rem)_minmax(0,34rem)_minmax(18.75rem,1fr)]" : "grid-cols-1 @[53rem]:grid-cols-[minmax(0,32.5rem)_minmax(18.75rem,1fr)]")}>
      {open ? <><nav aria-label={b("lessons")}>{rows}</nav><div className="flex min-w-0 flex-col gap-4" data-course-lesson="">{open.body}</div></> : column}
      <aside aria-label={t("preview")} className={cn("hidden min-h-[calc(100dvh-10rem)] justify-center self-stretch rounded-[18px] bg-muted p-6", open ? "@[63rem]:flex" : "@[53rem]:flex")}>
        <div className="sticky top-24 flex h-fit w-full justify-center">{preview(true)}</div>
      </aside>
    </div></div>

    <PhoneSheet open={Boolean(drawer) || panel === "author" || panel === "details"} onOpenChange={(next) => { if (next) return; if (panel === "sales" && props.salesUnsaved) props.onSalesDiscard?.(); setPanel(null); }}>
      {panel && <PhoneSheetContent fit title={(drawer ?? byId("details"))?.title ?? b("details")} closeLabel={app("phoneBack")} className={cn("overflow-y-auto", panel === "sales" && "lg:max-w-2xl!")} data-builder-panel={panel} dirty={(panel === "sales" && props.salesUnsaved) || undefined}>
        <div className={cn("flex flex-col gap-4", builderFields)}>{(drawer ?? byId(panel))?.body}</div></PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={previewing} onOpenChange={setPreviewing}>
      <PhoneSheetContent title={t("preview")} closeLabel={b("close")} className="overflow-y-auto"><p className="pb-2 text-xs text-muted-foreground">{b("previewNote")}</p>{preview(false)}</PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={publishing} onOpenChange={setPublishing}>
      <PhoneSheetContent fit title={b("publishTitle")} closeLabel={app("phoneBack")} className="overflow-y-auto" data-builder-publish-drawer="">
        <div className="flex flex-col gap-4">
          <p className="text-sm break-all text-muted-foreground">{props.shareLink ? new URL(props.shareLink).host : ""}{publicPath(kind, form.slug)}</p>
          {course && form.lessons.length > shown.length && <p className="text-sm" data-builder-hidden="">{b("stayHidden", { count: form.lessons.length - shown.length })}</p>}
          {props.problems.length > 0 && <ul className="overflow-hidden rounded-xl border" data-builder-problems="">{props.problems.map((problem) => <li key={problem.key} className="border-b border-[var(--hv-row-line)] last:border-b-0">
            <button type="button" onClick={() => { setPublishing(false); if (problem.row) props.onOpenLesson?.(problem.row); else if (problem.section) setPanel(problem.section); else if (problem.add) setAdding(true); }}
              className="flex min-h-12 w-full items-center gap-3 px-3 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"><span className="min-w-0 flex-1">{problem.text}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></button></li>)}</ul>}
          <Button type="button" className={builderMainButton} disabled={busy || props.problems.length > 0} onClick={() => { setPublishing(false); props.onPublish(); }} data-builder-confirm="">{course ? b("publishCourse") : t("publish")}</Button>
        </div></PhoneSheetContent>
    </PhoneSheet>
    <input ref={fileInput} type="file" className="sr-only" tabIndex={-1} aria-label={shared("files.chooseFile")} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    <PhoneSheet open={library} onOpenChange={setLibrary}>
      <PhoneSheetContent title={b("fromFiles")} closeLabel={b("close")} className="h-[85dvh] overflow-y-auto">{props.library}</PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={fileOpen !== null} onOpenChange={(next) => { if (!next) setFileOpen(null); }}>
      {fileOpen && <PhoneSheetContent fit title={chosen.find((file) => file.id === fileOpen)?.name ?? b("files")} closeLabel={app("phoneBack")} className="overflow-y-auto">
        {editable && <div className="flex flex-col gap-2">
          <ShownName id={fileOpen} form={form} set={set} label={b("shownName")} own={chosen.find((file) => file.id === fileOpen)?.name ?? ""} />
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { pick(fileOpen); setFileOpen(null); }}><Upload aria-hidden="true" />{b("replace")}</Button>
          <Button type="button" variant="outline" className="min-h-11 text-destructive" onClick={() => { set("fileIds", form.fileIds.filter((id) => id !== fileOpen)); setFileOpen(null); }}><Trash2 aria-hidden="true" />{b("removeFile")}</Button>
        </div>}
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
