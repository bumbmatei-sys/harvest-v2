/** Harvest-owned: a course or a digital product on a phone, in the shared page builder (builder-phone.tsx): cover, title, short text, lessons or files as rows, the rest in drawers. No kit code; notes in docs/ui-sources.md. */
"use client";
import { ShownName } from "./shown-name";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowRight, Ellipsis, ExternalLink, Eye, ImagePlus, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileVideo, FolderOpen, Globe, Megaphone, Pencil, Save, Undo2, Upload, Users, Archive, Type, ChevronRight, UserRound, ListTree, Play, AlignLeft, TrendingUp, Link as LinkIcon, type LucideIcon } from "lucide-react";
import { BuilderPhone, type BuilderProblem, type BuilderSection } from "@/components/builder/builder-phone";
import { useMediaQuery } from "@/hooks/use-media-query";
import { CalmCover } from "@/components/cards/calm-cover";
import { ImageSlot } from "@/components/image-slot";
import { AuthorAvatar } from "@/components/catalog/author-panel";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { notify } from "@/lib/toast";
import { UploadAlert, useUploadSentence } from "@/components/catalog/use-upload-sentence";
import { uploadCatalogFile, type StoredUploadOutcome } from "@/lib/stored-upload";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { editorCoverSrc, fileSize, sizeSymbol, maxFiles, move, newLesson, publicPath, type CatalogFile, type CatalogForm, type CatalogItem, type CatalogKind, type CourseStructure, type LessonForm } from "@/lib/catalog";
import { addLesson, addSection, canMoveLesson, maxCourseLessons, maxSections, moveLesson, partKey, showsStructure } from "@/lib/course-structure";
import type { PhoneTone } from "@/lib/phone-apps";

/** The drawing's solid play mark. */
const SolidPlay = ((props) => <Play {...props} fill="currentColor" />) as LucideIcon;

/** A lesson row opens its own screen; a publish problem opens the row's drawer, which hands over at once. */
function Open({ id, onOpen }: { id: string; onOpen?: (id: string) => void }) {
  useEffect(() => { onOpen?.(id); }, [id, onOpen]);
  return null;
}

/** A file's tile: its icon and colour by what it is. */
export function fileLooks(mime: string): { icon: LucideIcon; tone: PhoneTone } {
  if (mime === "application/pdf") return { icon: FileText, tone: "rose" };
  if (mime.startsWith("audio/")) return { icon: FileAudio, tone: "violet" };
  if (mime.startsWith("video/")) return { icon: FileVideo, tone: "indigo" };
  if (mime.startsWith("image/")) return { icon: FileImage, tone: "teal" };
  if (/sheet|excel|csv/.test(mime)) return { icon: FileSpreadsheet, tone: "green" };
  if (/zip|compressed/.test(mime)) return { icon: FileArchive, tone: "gold" };
  return { icon: FileText, tone: "blue" };
}

/** Reading time from the words, at 200 a minute. */
export function readingMinutes(body: unknown) {
  let text = "";
  const walk = (node: { text?: string; content?: unknown[] }) => { if (node.text) text += `${node.text} `; node.content?.forEach((child) => walk(child as { text?: string; content?: unknown[] })); };
  walk((body ?? {}) as { text?: string; content?: unknown[] });
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return words ? Math.max(1, Math.round(words / 200)) : 0;
}

export type CatalogBuilderProps = {
  /** Someone who may only read: the lessons and files are not sent to them, so none are listed. */ readerOnly?: boolean; kind: CatalogKind; tenantId: string; /** Null until it is first saved. */ item: CatalogItem | null; /** A new one: saves it, for what needs a saved one. */ onCreate?: (lesson?: "video" | "text") => void; form: CatalogForm; files: CatalogFile[]; editable: boolean; dirty: boolean; /** "Saving…", "Not saved yet" or "Saved". */ savedNote: string; busy: boolean;
  backHref: string; status: React.ReactNode; alerts: React.ReactNode; accessLabel: string; /** The address people would open. */ shareLink: string; problems: BuilderProblem[];
  set: <K extends keyof CatalogForm>(key: K, value: CatalogForm[K]) => void; /** Adds an upload to the download's files as they are when it ends. */ addFile: (fileId: string, name: string, replacing: string | null) => void; /** Undoes the removal of one file. */ putBackFile: (fileId: string, at: number) => void; onTitle: (title: string) => void; onAddress: (slug: string) => void; onFiles: (files: CatalogFile[]) => void;
  onCover: (coverFileId: string | null, version: number) => void;
  /** A running autosave is waited for, none starts while a cover saves, and the cover sends the newest version. */
  settle: () => Promise<void>; onCoverBusy: (busy: boolean) => void; version: () => number;
  onSave: () => void; onPublish: () => void; onUnpublish: () => void; onArchive: () => void;
  /** The bodies of the drawers the editor owns. */ access: ReactNode; sales: ReactNode; /** The sales page holds words that could not be saved: closing its drawer asks. */ salesUnsaved?: boolean; /** The person chose to discard those words. */ onSalesDiscard?: () => void; discover: ReactNode; preview: ReactNode; library?: ReactNode;
  /** A course learners may have progress in: removing a lesson asks first. */ askRemove?: (key: string, then: () => void) => void;
  /** Courses: the structure and its setter, the lesson to open, and the extra drawers (sections and names, linked projects, learner progress). */
  /** Who it shows as its author. */ author: ReactNode; authorRow: { name: string; line: string; userId: string | null; loading?: boolean }; setStructure?: (next: CourseStructure) => void; /** Puts one removed lesson back where it was, leaving every other change. */ restoreLesson?: (lesson: LessonForm, at: number) => void; onOpenLesson?: (key: string) => void; structure?: ReactNode; linked?: ReactNode; progress?: ReactNode; /** Courses: the course offered after this one. */ nextCourse?: ReactNode;
};

/** The cover as the image slot needs it: it saves by its own route, after any running autosave, with the newest version. */
export function useCatalogCover({ tenantId, item, settle, version, onCover, onCoverBusy, onFiles }: Pick<CatalogBuilderProps, "tenantId" | "settle" | "version" | "onCover" | "onCoverBusy" | "onFiles"> & { item: CatalogItem | null }) {
  const request = useRequest(), [gone, setGone] = useState(false), previous = useRef<string | null>(null);
  async function refresh() {
    const list = await request<CatalogFile[]>(`/api/workspaces/${tenantId}/files?for=catalog`, { method: "GET" });
    if (list.ok) onFiles(list.data);
  }
  async function cover(next: string | null) {
    if (!item) return null;
    await settle();
    const result = await request<{ version: number; coverFileId: string | null }>(`/api/workspaces/${tenantId}/catalog/${item.id}/publication`, { method: "PUT", body: { version: version(), coverFileId: next } });
    if (!result.ok) return result.error;
    previous.current = item.coverFileId ?? null; setGone(false);
    onCover(result.data.coverFileId, result.data.version);
    return null;
  }
  const held = useRef(new WeakMap<File, () => Promise<StoredUploadOutcome>>()), sentence = useUploadSentence(true);
  async function coverFile(file: File, onProgress: (percent: number) => void) {
    onCoverBusy(true);
    try {
      // "Try again" hands the same file back: what was already sent is not sent again.
      const done = await (held.current.get(file)?.() ?? uploadCatalogFile(request, tenantId, file, { publicPicture: true, onProgress }));
      await refresh();
      if (!done.ok) { if (done.again) held.current.set(file, done.again); else held.current.delete(file); return sentence(done); }
      return await cover(done.id);
    } finally { onCoverBusy(false); }
  }
  const url = item?.coverFileId && !gone ? editorCoverSrc(tenantId, item.id, item.coverFileId) : null;
  return { refresh, url, slot: { url, onUrlFailed: () => setGone(true), onFile: coverFile, onRemove: item?.coverFileId ? () => cover(null) : undefined, onUndo: () => cover(previous.current) } };
}

/** A course's lessons as rows, and what can be done to them, for both layouts. */
export function useCatalogLessons(props: Pick<CatalogBuilderProps, "form" | "setStructure" | "onOpenLesson" | "askRemove" | "restoreLesson">) {
  const { form } = props, l = useTranslations("Catalog.lessons"), s = useTranslations("Catalog.structure"), b = useTranslations("Catalog.builder");
  const lessonWord = form.labels.lesson.trim() || s("words.lesson"), lessonName = form.labels.lesson.trim() || s("defaults.lesson"), sectionName = form.labels.section.trim() || s("defaults.section");
  const where = (lesson: LessonForm) => {
    if (!showsStructure(form)) return null;
    const at = form.sections.findIndex((row) => row.key === lesson.section);
    return form.sections[at]?.title.trim() || s("numbered", { label: sectionName, number: at + 1 });
  };
  /** A lesson added as a video is one from the start, before its link is pasted. */
  const isVideo = (lesson: LessonForm) => Boolean(lesson.videoUrl.trim()) || lesson.videoLesson === true;
  const summary = (lesson: LessonForm) => {
    const minutes = readingMinutes(lesson.body);
    const length = lesson.durationMinutes ?? (isVideo(lesson) ? 0 : minutes);
    const type = isVideo(lesson) ? (length ? b("videoMinutes", { minutes: length }) : b("video")) : length ? b("textMinutes", { minutes: length }) : b("text");
    return [where(lesson), type, lesson.published ? null : l("draft")].filter(Boolean).join(" · ");
  };
  const rows = form.lessons.map((lesson, at) => ({
    id: lesson.key, label: lesson.title.trim() || s("numbered", { label: lessonName, number: at + 1 }), summary: summary(lesson), hidden: false, problem: false,
    ...(isVideo(lesson) ? { icon: SolidPlay, tone: "rose" as PhoneTone } : { icon: AlignLeft, tone: "blue" as PhoneTone }),
  }));
  const structureOf = () => ({ levels: form.levels, sections: form.sections, lessons: form.lessons });
  function addOne(video: boolean) {
    const lesson = { ...newLesson(), ...(video ? { videoLesson: true } : {}) };
    props.setStructure?.(addLesson(structureOf(), lesson));
    // A new lesson opens at once.
    props.onOpenLesson?.(lesson.key);
    return lesson.key;
  }
  /** One step at a time, so a lesson crosses into the neighbouring section as the up and down moves do. */
  function moveBy(id: string, by: number) {
    let next: CourseStructure = structureOf();
    const step = by < 0 ? -1 : 1;
    for (let n = 0; n < Math.abs(by) && canMoveLesson(next, id, step); n += 1) next = moveLesson(next, id, step);
    props.setStructure?.(next);
  }
  const toggle = (id: string) => props.setStructure?.({ ...structureOf(), lessons: form.lessons.map((lesson) => (lesson.key === id ? { ...lesson, published: !lesson.published } : lesson)) });
  /** Removes (asking first where people's progress would go) and returns what puts it back. */
  function remove(id: string) {
    const before = structureOf(), take = () => props.setStructure?.({ ...before, lessons: before.lessons.filter((lesson) => lesson.key !== id) });
    if (props.askRemove) props.askRemove(id, take); else take();
    return () => props.restoreLesson?.(before.lessons.find((lesson) => lesson.key === id)!, before.lessons.findIndex((lesson) => lesson.key === id));
  }
  /** Minutes a learner needs: the owner's figure, or the reading time of a text. */
  const length = (lesson: LessonForm) => lesson.durationMinutes ?? (lesson.videoUrl.trim() ? 0 : readingMinutes(lesson.body));
  const kindLine = (lesson: LessonForm) => summary({ ...lesson, section: "", published: true });
  return { lessonWord, lessonName, sectionName, rows, summary, length, kindLine, structureOf, addOne, moveBy, toggle, remove, isVideo };
}

/** The drawers both layouts open. */
export function useCatalogSections(props: CatalogBuilderProps, narrow = false): BuilderSection[] {
  const { kind, form, editable, item, set } = props, course = kind === "course", published = item?.state === "published";
  const t = useTranslations("Catalog.editor"), b = useTranslations("Catalog.builder");
  const address = `${props.shareLink ? new URL(props.shareLink).host : ""}${publicPath(kind, form.slug)}`;
  return [
    { id: "details", title: b("details"), meta: narrow ? undefined : publicPath(kind, form.slug), icon: Type, tone: "blue", body: <>
      <Field><FieldLabel htmlFor="product-title">{t("fields.title")}</FieldLabel>
        <Input id="product-title" className="min-h-11" value={form.title} maxLength={120} disabled={!editable || (props.busy && !item)} onChange={(event) => props.onTitle(event.target.value)} /></Field>
      <Field><FieldLabel htmlFor="product-summary">{t("fields.summaryOptional")}</FieldLabel>
        <Textarea id="product-summary" rows={4} value={form.summary} maxLength={2000} disabled={!editable || (props.busy && !item)} onChange={(event) => set("summary", event.target.value)} /></Field>
      <Field><FieldLabel htmlFor="product-address">{t("fields.address")}</FieldLabel>
        <Input id="product-address" className="min-h-11" dir="ltr" value={form.slug} maxLength={60} readOnly={!editable || published} onChange={(event) => props.onAddress(event.target.value.toLowerCase())} />
        <p className="text-xs break-all text-muted-foreground">{address}</p></Field>
    </> },
    ...(course && !props.readerOnly ? [{ id: "structure", title: b("structure"), meta: b("lessonCount", { count: form.lessons.length }), icon: ListTree, tone: "indigo" as PhoneTone, body: props.structure }] : []),
    // Shown once, as the row under the title.
    { id: "author", title: b("author"), icon: UserRound, tone: "violet", body: props.author, unlisted: true },
    ...(props.sales ? [{ id: "sales", title: t("steps.sales"), icon: Megaphone, tone: "fuchsia" as PhoneTone, body: props.sales, dirty: props.salesUnsaved, onDiscard: props.onSalesDiscard }] : []),
    { id: "access", title: course ? b("whoCanJoin") : t("steps.access"), meta: props.accessLabel, icon: Users, tone: "green", body: props.access },
    ...(published ? [{ id: "discover", title: b("discover"), icon: Globe, tone: "teal" as PhoneTone, body: props.discover }] : []),
    ...(props.nextCourse ? [{ id: "next", title: b("nextCourse"), icon: ArrowRight, tone: "teal" as PhoneTone, body: props.nextCourse }] : []),
    ...(props.linked ? [{ id: "linked", title: b("linked"), icon: LinkIcon, tone: "violet" as PhoneTone, body: props.linked }] : []),
    ...(props.progress ? [{ id: "progress", title: b("progress"), icon: TrendingUp, tone: "gold" as PhoneTone, body: props.progress }] : []),
  ];

}

/** Uploading a file of a download (new, or in place of one), for both layouts. */
export function useCatalogUpload({ tenantId, addFile }: Pick<CatalogBuilderProps, "tenantId" | "addFile">, refresh: () => Promise<void>) {
  const request = useRequest(), [failed, setFailed] = useState<{ message: string; retry?: () => void } | null>(null), sentence = useUploadSentence(false);
  const input = useRef<HTMLInputElement>(null), replacing = useRef<string | null>(null), open = useRef(true), t = useTranslations("Catalog.files");
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  async function settle(work: Promise<StoredUploadOutcome>, old: string | null, name: string) {
    setFailed(null);
    const done = await work;
    await refresh();
    if (done.ok) { addFile(done.id, name, old); return; }
    // The layout changed meanwhile: the reason is still said, with the file it is about.
    if (!open.current) { notify.error(t("notAdded", { name, reason: sentence(done) })); return; }
    const again = done.again;
    setFailed({ message: sentence(done), ...(again ? { retry: () => void settle(again(), old, name) } : {}) });
  }
  async function upload(file: File) {
    if (input.current) input.current.value = "";
    const old = replacing.current;
    replacing.current = null;
    await settle(uploadCatalogFile(request, tenantId, file), old, file.name);
  }
  const pick = (old: string | null) => { replacing.current = old; input.current?.click(); };
  return { input, upload, pick, uploadAlert: failed && <UploadAlert message={failed.message} onRetry={failed.retry} /> };
}

export function CatalogBuilderPhone(props: CatalogBuilderProps) {
  const { kind, tenantId, item, form, files, editable, dirty, busy, set } = props;
  const course = kind === "course", narrow = useMediaQuery("(max-width: 359px)"), s = useTranslations("Catalog.structure");
  const t = useTranslations("Catalog.editor"), b = useTranslations("Catalog.builder"), shared = useTranslations("Catalog"), format = useFormatter();
  const address = `${props.shareLink ? new URL(props.shareLink).host : ""}${publicPath(kind, form.slug)}`;
  const [library, setLibrary] = useState(false), [publishing, setPublishing] = useState(false), [previewing, setPreviewing] = useState(false);
  const chosen = useRef(form.fileIds);
  useEffect(() => { chosen.current = form.fileIds; }, [form.fileIds]);
  const published = item?.state === "published";
  const byId = new Map(files.map((file) => [file.id, file]));
  const size = (file: CatalogFile) => { const { value, unit } = fileSize(file.size); return `${format.number(value)} ${sizeSymbol[unit]}`; };

  const covers = useCatalogCover(props);
  const { input, upload, pick, uploadAlert } = useCatalogUpload(props, covers.refresh);
  const { lessonWord, rows: lessonRows, structureOf, addOne, moveBy, toggle, remove } = useCatalogLessons(props);
  const rows = course ? lessonRows : form.fileIds.map((id) => byId.get(id)).filter((file): file is CatalogFile => Boolean(file)).map((file) => ({
    id: file.id, label: form.fileTitles[file.id]?.trim() || file.name, summary: size(file), hidden: false, problem: file.status !== "ready", ...fileLooks(file.mime),
  }));
  const problems = props.problems;

  const sections = useCatalogSections(props, narrow);
  const menu = <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52" sheetTitle={t("moreActions")}>
      {editable && <DropdownMenuItem className="min-h-11" disabled={busy || !dirty} onSelect={props.onSave}><Save aria-hidden="true" />{t("saveDraft")}</DropdownMenuItem>}
      {published && <DropdownMenuItem asChild className="min-h-11"><a href={publicPath(kind, form.slug)} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("openPage")}</a></DropdownMenuItem>}
      {editable && published && <DropdownMenuItem className="min-h-11" disabled={busy} onSelect={props.onUnpublish}><Undo2 aria-hidden="true" />{t("unpublish")}</DropdownMenuItem>}
      {editable && item && <DropdownMenuItem variant="destructive" className="min-h-11" disabled={busy} onSelect={props.onArchive}><Archive aria-hidden="true" />{t("archive")}</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>;

  return <>
    <BuilderPhone overlay={{ open: previewing || library, close: () => { setPreviewing(false); setLibrary(false); } }} title={b(course ? "courseTitle" : "productTitle")} status={props.status} savedNote={props.savedNote} backHref={props.backHref} menu={menu} onPreview={() => setPreviewing(true)}
      alerts={<>{props.alerts}{uploadAlert}</>}
      header={(open) => <section className="flex flex-col gap-1" aria-label={b("header")} data-builder-header="">
        {!item ? <button type="button" onClick={() => props.onCreate?.()} data-course-add-cover="" className="flex h-44 w-full flex-col items-center justify-center gap-2 rounded-2xl bg-muted text-sm font-semibold text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <ImagePlus aria-hidden="true" className="size-5" />{b("addCover")}</button> : <ImageSlot ratio={2} pill shape="cover" label={b("cover")} tenantId={tenantId} disabled={!editable} {...covers.slot}>
          {/* No picture yet: the shared calm landscape; the drawn house is never used. */}
          <CalmCover seed={form.slug || kind} className={cn("absolute inset-0 [&+button]:m-auto [&+button]:inset-0 [&+button]:h-fit [&+button]:w-fit [&+button]:rounded-full [&+button]:bg-background/85 [&+button]:px-4 [&+button]:py-2", props.readerOnly && "[&+button]:hidden")} />
        </ImageSlot>}
        <button type="button" onClick={() => open("details")} data-builder-profile="" className="flex min-h-11 w-full flex-col items-start gap-1 rounded-lg px-1 pt-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="flex max-w-full items-center gap-2 text-[27px] leading-tight font-bold tracking-tight"><span className="break-words">{form.title || b("addTitle")}</span>{!props.readerOnly && <Pencil aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}</span>
          {(form.summary || !props.readerOnly) && <span className="line-clamp-3 text-base text-muted-foreground">{form.summary || b("addSummary")}</span>}
        </button>
        {item && <button type="button" onClick={() => open("author")} data-builder-author="" aria-busy={props.authorRow.loading || undefined} aria-label={props.authorRow.loading ? props.authorRow.name : undefined} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-1 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {props.authorRow.loading ? <Skeleton className="h-10 min-w-0 flex-1" /> : <><AuthorAvatar name={props.authorRow.name} userId={props.authorRow.userId} />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{props.authorRow.name}</span><span className="block truncate text-xs text-muted-foreground">{props.authorRow.line}</span></span></>}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </button>}
      </section>}
      rows={{ title: course ? b("lessons") : b("files"), items: rows, onClosed: () => undefined,
        onOpen: course ? props.onOpenLesson : undefined,
        fields: (id) => course ? <Open id={id} onOpen={props.onOpenLesson} /> : <>
          <p className="text-sm break-all">{byId.get(id)?.name}</p>
          {editable && <ShownName id={id} form={form} set={set} label={b("shownName")} own={byId.get(id)?.name ?? ""} />}
          {editable && <Button type="button" variant="outline" className="min-h-11" onClick={() => pick(id)}><Upload aria-hidden="true" />{b("replace")}</Button>}
        </>,
        onMove: (id, by) => { if (course) { moveBy(id, by); return; } const at = chosen.current.indexOf(id); set("fileIds", move(chosen.current, at, at + by)); },
        onToggle: course ? toggle : undefined,
        onRemove: (id) => {
          if (course) return remove(id);
          const at = chosen.current.indexOf(id); set("fileIds", chosen.current.filter((other) => other !== id)); return () => props.putBackFile(id, at);
        } }}
      add={course ? { label: b("addLesson", { label: lessonWord }), searchLabel: b("search"), suggested: [], inline: true, full: form.lessons.length >= maxCourseLessons ? b("fullLessons", { max: maxCourseLessons }) : undefined,
        secondary: editable && form.sections.length < maxSections ? { label: b("addSection", { label: form.labels.section.trim() || s("words.section") }), onClick: () => {
          props.setStructure?.(addSection(structureOf(), { key: partKey("section"), title: "", level: form.levels[form.levels.length - 1]?.key ?? null }));
          requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-builder-section="structure"]')?.click());
        } } : undefined,
        options: [{ key: "video", group: b("lessons"), name: b("videoLesson", { label: lessonWord }), icon: SolidPlay, tone: "rose", disabled: editable ? undefined : t("readOnly"), add: () => addOne(true) },
          { key: "text", group: b("lessons"), name: b("textLesson", { label: lessonWord }), icon: AlignLeft, tone: "blue", disabled: editable ? undefined : t("readOnly"), add: () => addOne(false) }] }
        : { label: b("addFile"), searchLabel: b("search"), suggested: [], full: form.fileIds.length >= maxFiles ? b("full", { max: maxFiles }) : undefined,
        options: [{ key: "upload", group: b("files"), name: b("upload"), icon: Upload, tone: "blue", disabled: editable ? undefined : t("readOnly"), add: () => { pick(null); return ""; } },
          { key: "link", group: b("files"), name: b("fromFiles"), icon: FolderOpen, tone: "gold", add: () => { setLibrary(true); return ""; } }] }}
      sections={sections}
      readOnly={props.readerOnly}
      publish={{ label: published ? (dirty ? b("saveChanges") : b("published")) : course ? b("publishCourse") : t("publish"), title: b("publishTitle"), disabled: !editable || busy || (published && !dirty), open: publishing,
        onOpenChange: (open) => { if (published) { if (open) props.onSave(); } else setPublishing(open); }, problems,
        body: <><p className="text-sm break-all text-muted-foreground">{address}</p>
          {course && form.lessons.some((lesson) => !lesson.published) && <p className="text-sm" data-builder-hidden="">{b("stayHidden", { count: form.lessons.filter((lesson) => !lesson.published).length })}</p>}</>,
        onConfirm: () => { setPublishing(false); props.onPublish(); } }} />
    <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={shared("files.chooseFile")} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    <PhoneSheet open={library} onOpenChange={setLibrary}>
      <PhoneSheetContent title={b("fromFiles")} closeLabel={b("close")} className="h-[85dvh] overflow-y-auto">{props.library}</PhoneSheetContent>
    </PhoneSheet>
    <PhoneSheet open={previewing} onOpenChange={setPreviewing}>
      <PhoneSheetContent title={t("preview")} closeLabel={b("close")} className="h-[92dvh] overflow-y-auto"><div className="flex items-center gap-2 pb-2 text-xs text-muted-foreground"><Eye aria-hidden="true" className="size-4" />{b("previewNote")}</div>{props.preview}</PhoneSheetContent>
    </PhoneSheet>
  </>;
}
