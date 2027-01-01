/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/components/course-modules.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, BookOpen, ChevronDown, ChevronRight, FileText, Paperclip, Plus, Tags, Trash2, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Attachment, AttachmentContent, AttachmentDescription, AttachmentMedia, AttachmentTitle } from "@/components/ui/attachment";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/empty-state";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import dynamic from "next/dynamic";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import type { DocContent } from "@/lib/docs";
import type { RichDoc } from "@/lib/rich-text";
import { CatalogFilePicker } from "@/components/catalog/catalog-file-picker";
import { fileSizeFormat, maxLessonAttachments, maxScripture, newLesson, validOutline, type CatalogFile, type CatalogForm, type CourseStructure, type LabelsForm, type LessonForm } from "@/lib/catalog";
import { phoneFormDialog } from "@/lib/phone-form";
import {
  addLesson, addLevel, addSection, canMoveLesson, canMoveSection, canRemoveSection, labelKinds, labelLimit, maxCourseLessons, maxLevels, maxSections,
  moveLesson, moveLevel, moveSection, partKey, removeLevel, removeSection, showsStructure, validLabel, type LabelKind,
} from "@/lib/course-structure";
import { parseVideoLink } from "@/lib/lesson-video";
import { cn } from "@/lib/utils";
import { PhoneDrawer } from "@/components/phone-drawer";
import { useMediaQuery } from "@/hooks/use-media-query";

// The Docs writing surface loads with the first lesson opened.
const LessonTextEditor = dynamic(() => import("@/components/catalog/lesson-text-editor"), { ssr: false, loading: () => <div className="min-h-48 rounded-md border" aria-busy="true" /> });

type Value = Pick<CatalogForm, "levels" | "sections" | "lessons" | "labels">;
type Names = Record<LabelKind, { title: string; word: string }>;

/** The course's names for its parts: `title` for headings and placeholders ("Week"), `word` inside sentences ("Add week"). */
function useNames(labels: LabelsForm): Names {
  const t = useTranslations("Catalog.structure");
  return Object.fromEntries(labelKinds.map((kind) => {
    const own = labels[kind].trim();
    return [kind, own ? { title: own, word: own } : { title: t(`defaults.${kind}`), word: t(`words.${kind}`) }];
  })) as Names;
}

function MoveButtons({ label, number, up, down, onMove, onRemove, removable, disabled }: {
  label: string; number: number; up: boolean; down: boolean; onMove: (direction: -1 | 1) => void; onRemove: () => void; removable: boolean; disabled: boolean;
}) {
  const t = useTranslations("Catalog.structure");
  return <div className="flex items-center gap-1">
    <Button type="button" variant="outline" size="icon" className="size-11" disabled={disabled || !up} aria-label={t("moveUp", { label, number })} onClick={() => onMove(-1)}><ArrowUp aria-hidden="true" /></Button>
    <Button type="button" variant="outline" size="icon" className="size-11" disabled={disabled || !down} aria-label={t("moveDown", { label, number })} onClick={() => onMove(1)}><ArrowDown aria-hidden="true" /></Button>
    <Button type="button" variant="outline" size="icon" className="size-11" disabled={disabled || !removable} aria-label={t("remove", { label, number })} onClick={onRemove}><Trash2 aria-hidden="true" /></Button>
  </div>;
}

/** The lesson's files library context: the ministry's private files, shared by every lesson card. */
type FilesContext = { tenantId: string; files: CatalogFile[]; onFiles: (files: CatalogFile[]) => void; onAddFile?: (lessonKey: string, fileId: string, name: string) => void };

/**
 * A lesson's files (up to 20): the chosen files as attachment chips (attachment4), and Files opens the shared CatalogFilePicker (upload or pick from the
 * ministry's private files, order, remove) in a dialog, full screen on a phone. Saved with the draft; enrolled learners download them under Resources.
 */
function LessonFiles({ lesson, number, word, context, patch, disabled }: { lesson: LessonForm; number: number; word: string; context: FilesContext;
  patch: (key: string, change: Partial<LessonForm>) => void; disabled: boolean }) {
  const t = useTranslations("Catalog.attachments"), format = useFormatter(), [open, setOpen] = useState(false);
  const byId = new Map(context.files.map((file) => [file.id, file]));
  const chosen = lesson.attachmentFileIds.map((id) => byId.get(id)).filter((file): file is CatalogFile => Boolean(file));
  const size = (file: CatalogFile) => format.number(...fileSizeFormat(file.size));
  const set = (next: string[]) => patch(lesson.key, { attachmentFileIds: next });
  return <div className="space-y-2" data-lesson-files="">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm font-medium">{t("title")}</p>
      {!disabled && <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" aria-label={t("manageNamed", { label: word, number })} onClick={() => setOpen(true)}>
        <Paperclip aria-hidden="true" />{t("manage")}</Button>}
    </div>
    {chosen.length > 0 && <ul className="flex flex-wrap gap-2" aria-label={t("listLabel", { label: word, number })}>
      {chosen.map((file) => <li key={file.id} className="min-w-0 max-w-full">
        <Attachment size="sm" className="max-w-full pe-1">
          <AttachmentMedia><FileText aria-hidden="true" /></AttachmentMedia>
          <AttachmentContent className="min-w-0">
            <AttachmentTitle title={file.name}>{file.name}</AttachmentTitle>
            <AttachmentDescription>{size(file)}</AttachmentDescription>
          </AttachmentContent>
          {!disabled && <Button type="button" variant="ghost" size="icon" className="size-11 lg:size-7" aria-label={t("remove", { name: file.name })}
            onClick={() => set(lesson.attachmentFileIds.filter((id) => id !== file.id))}><X aria-hidden="true" /></Button>}
        </Attachment>
      </li>)}
    </ul>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className={`grid-cols-[minmax(0,1fr)] overflow-y-auto sm:max-h-[90dvh] sm:max-w-2xl ${phoneFormDialog}`} data-lesson-files-dialog="">
        <DialogHeader><DialogTitle>{t("dialogTitle", { label: word, number })}</DialogTitle></DialogHeader>
        <CatalogFilePicker tenantId={context.tenantId} value={lesson.attachmentFileIds} onChange={set} files={context.files} onFiles={context.onFiles} disabled={disabled}
          onAdd={context.onAddFile && ((id, name) => context.onAddFile!(lesson.key, id, name))}
          chosenLabel={t("chosen")} limit={maxLessonAttachments} />
        <DialogFooter><DialogClose asChild><Button type="button" className="min-h-11 lg:min-h-9">{t("done")}</Button></DialogClose></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

function LessonCard({ lesson, number, names, value, open, setOpen, onChange, patch, disabled, problems, context, nested, phone, videoLesson, askRemove }: {
  askRemove?: (key: string, then: () => void) => void;
  /** Added as a video lesson. */ videoLesson: boolean;
  /** Below 1024px (Harvest Mobile M8, list-block26 rows): a row that opens the lesson full screen in the phone drawer. */ phone: boolean;
  lesson: LessonForm; nested: boolean; number: number; names: Names; value: Value; open: string | null; setOpen: (key: string | null) => void; context: FilesContext;
  onChange: (next: CourseStructure) => void; patch: (key: string, change: Partial<LessonForm>) => void; disabled: boolean; problems: boolean;
}) {
  const t = useTranslations("Catalog.lessons"), s = useTranslations("Catalog.structure");
  const [sheet, setSheet] = useState(false);
  const expanded = phone ? sheet : open === lesson.key, titleId = `lesson-title-${lesson.key}`, videoId = `lesson-video-${lesson.key}`;
  const badVideo = problems && lesson.videoUrl.trim() !== "" && !parseVideoLink(lesson.videoUrl), word = names.lesson.word;
  const badOutline = problems && !validOutline(lesson.outline);
  // A video lesson has its link field from the start; a text lesson shows it once asked (or when it has a link).
  const [asked, setAsked] = useState(false), showVideo = asked || videoLesson || lesson.videoUrl !== "", video = parseVideoLink(lesson.videoUrl);
  const writing = <LessonTextEditor value={lesson.body as DocContent} label={s("bodyLabel", { label: word, number })} disabled={disabled} onChange={(body) => patch(lesson.key, { body: body as unknown as RichDoc })} />;
  const fields = <>
      <div className="flex flex-wrap items-start gap-3">
        <span aria-hidden="true" className="mt-2 flex size-7 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-medium tabular-nums">{number}</span>
        <Field className="min-w-48 flex-1">
          <FieldLabel htmlFor={titleId} className="sr-only">{s("titleLabel", { label: word, number })}</FieldLabel>
          <Input id={titleId} className="min-h-11" value={lesson.title} maxLength={120} disabled={disabled} placeholder={s("titlePlaceholder", { label: names.lesson.title })}
            aria-invalid={problems && !lesson.title.trim() ? true : undefined} onChange={(event) => patch(lesson.key, { title: event.target.value })} />
        </Field>
        <MoveButtons label={word} number={number} disabled={disabled} up={canMoveLesson(value, lesson.key, -1)} down={canMoveLesson(value, lesson.key, 1)}
          onMove={(direction) => onChange(moveLesson(value, lesson.key, direction))} removable
          onRemove={() => { const remove = () => { onChange({ ...value, lessons: value.lessons.filter((item) => item.key !== lesson.key) }); if (expanded) { setOpen(null); setSheet(false); } }; if (askRemove) askRemove(lesson.key, remove); else remove(); }} />
      </div>
      {showVideo ? <Field data-invalid={badVideo ? true : undefined}>
        <FieldLabel htmlFor={videoId}>{t("video")}</FieldLabel>
        <Input id={videoId} type="url" inputMode="url" dir="ltr" className="min-h-11" value={lesson.videoUrl} maxLength={2048} disabled={disabled} placeholder={t("videoPlaceholder")}
          aria-invalid={badVideo ? true : undefined} aria-describedby={badVideo ? `${videoId}-error` : undefined} onChange={(event) => patch(lesson.key, { videoUrl: event.target.value })} />
        {badVideo && <FieldError id={`${videoId}-error`}>{t("videoInvalid")}</FieldError>}
        {expanded && video && <div className="pt-1" data-lesson-preview=""><LessonVideoPlayer key={lesson.videoUrl} video={video} title={lesson.title} opened /></div>}
      </Field> : !disabled && <Button type="button" variant="outline" className="min-h-11" onClick={() => setAsked(true)}><Video aria-hidden="true" />{t("addVideo")}</Button>}
      {/* On a phone the text comes straight under the video; scripture and outline follow the files. */}
      {phone && expanded && writing}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Label htmlFor={`lesson-published-${lesson.key}`} className="flex min-h-11 items-center gap-3 font-normal">
          <Switch id={`lesson-published-${lesson.key}`} checked={lesson.published} disabled={disabled} onCheckedChange={(published) => patch(lesson.key, { published })} />
          {t("published")}
        </Label>
        <div className="flex items-center gap-2">
          {!lesson.published && <StatusBadge tone="neutral" label={t("draft")} />}
          {!phone && <Button type="button" variant="ghost" className="min-h-11" aria-expanded={expanded} aria-controls={`lesson-body-${lesson.key}`} onClick={() => setOpen(expanded ? null : lesson.key)}>
            {t(expanded ? "hideBody" : "editBody")}<ChevronDown className={cn("transition-transform motion-reduce:transition-none", expanded && "rotate-180")} aria-hidden="true" />
          </Button>}
        </div>
      </div>
      <LessonFiles lesson={lesson} number={number} word={word} context={context} patch={patch} disabled={disabled} />
      {expanded && <div id={`lesson-body-${lesson.key}`} className="space-y-4">
        {!phone && writing}
        <Field>
          <FieldLabel htmlFor={`lesson-scripture-${lesson.key}`}>{t("scripture")}</FieldLabel>
          <Textarea id={`lesson-scripture-${lesson.key}`} rows={3} value={lesson.scripture} maxLength={maxScripture} disabled={disabled} placeholder={t("scripturePlaceholder")}
            onChange={(event) => patch(lesson.key, { scripture: event.target.value })} />
        </Field>
        <Field data-invalid={badOutline ? true : undefined}>
          <FieldLabel htmlFor={`lesson-outline-${lesson.key}`}>{t("outline")}</FieldLabel>
          <Textarea id={`lesson-outline-${lesson.key}`} rows={4} value={lesson.outline} disabled={disabled} placeholder={t("outlinePlaceholder")}
            aria-invalid={badOutline ? true : undefined} aria-describedby={badOutline ? `lesson-outline-${lesson.key}-error` : undefined}
            onChange={(event) => patch(lesson.key, { outline: event.target.value })} />
          {badOutline && <FieldError id={`lesson-outline-${lesson.key}-error`}>{t("outlineInvalid")}</FieldError>}
        </Field>
      </div>}
  </>;
  if (phone) {
    const name = lesson.title.trim() || s("numbered", { label: names.lesson.title, number });
    const caption = [lesson.videoUrl.trim() ? t("video") : null, lesson.published ? t("published") : t("draft")].filter(Boolean).join(" · ");
    const invalid = problems && (!lesson.title.trim() || badVideo || badOutline);
    return <li>
      <button type="button" onClick={() => setSheet(true)} data-lesson-row="" data-invalid={invalid || undefined}
        className={cn("flex min-h-14 w-full items-center gap-3 rounded-lg border bg-card p-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", invalid && "border-destructive")}>
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full border bg-muted text-xs font-medium tabular-nums">{number}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{name}</span><span className="block truncate text-xs text-muted-foreground">{caption}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <PhoneDrawer open={sheet} onOpenChange={setSheet} size="full" title={name} data-lesson-sheet="">
        <div data-lesson className="space-y-4 p-4">{fields}</div>
      </PhoneDrawer>
    </li>;
  }
  // Inside a section panel the nested card stays flat; a plain lesson list is top level and keeps the shared lift.
  return <li><Card data-lesson className={cn("gap-0 py-0", nested && "shadow-none")}>
    <CardContent className="space-y-4 p-4">{fields}</CardContent>
  </Card></li>;
}

/**
 * A course's content: its own names for levels, sections and lessons, then the structure. Levels are optional; a course that is one untitled section
 * reads as the plain ordered lesson list it always was. Up and down move within a group and, at its edge, into the neighbouring section or level (no
 * dragging, so it works by keyboard and on phones). One lesson body editor is mounted at a time. The server stores the order and checks every rule.
 */
export function LessonListEditor({ value, onChange: publish, onLabels, disabled, problems, tenantId, files, onFiles, onAddFile, structureOnly = false, askRemove }: {
  /** A course learners may have progress in: removing a lesson asks first. */ askRemove?: (key: string, then: () => void) => void;
  /** The phone builder's drawer: sections, levels and names only; the lessons are already on its screen. */ structureOnly?: boolean;
  value: Value; onChange: (next: CourseStructure) => void; onLabels: (next: LabelsForm) => void; disabled: boolean; problems: boolean;
  /** The ministry's private files for the lesson files picker. */ tenantId: string; files: CatalogFile[]; onFiles: (files: CatalogFile[]) => void; /** Adds an upload to a lesson as it is when the upload ends. */ onAddFile?: (lessonKey: string, fileId: string, name: string) => void;
}) {
  const t = useTranslations("Catalog.structure"), names = useNames(value.labels), phone = useMediaQuery("(max-width: 1023.98px)");
  const [open, setOpen] = useState<string | null>(value.lessons[0]?.key ?? null), [namesOpen, setNamesOpen] = useState(false);
  const [videoKeys, setVideoKeys] = useState<ReadonlySet<string>>(() => new Set());
  // The editor's change callback may outlive a render, so edits are applied to the latest value, not the one the callback was created with.
  const latest = useRef(value);
  useEffect(() => { latest.current = value; }, [value]);
  // Every change also updates the latest value at once, so an editor that reports its body while unmounting (closing one lesson to open another)
  // applies it to the new structure, not to the one before the change.
  const onChange = (next: CourseStructure) => { latest.current = { ...latest.current, ...next }; publish(next); };
  const patch = (key: string, change: Partial<LessonForm>) =>
    onChange({ ...latest.current, lessons: latest.current.lessons.map((lesson) => (lesson.key === key ? { ...lesson, ...change } : lesson)) });
  function add(video: boolean, section?: string) {
    const lesson = newLesson();
    if (video) setVideoKeys((keys) => new Set(keys).add(lesson.key));
    onChange(addLesson(value, lesson, section)); setOpen(lesson.key);
  }
  const number = (key: string) => value.lessons.findIndex((lesson) => lesson.key === key) + 1;
  const sectionName = (index: number, title: string) => title.trim() || t("numbered", { label: names.section.title, number: index });
  const card = (lesson: LessonForm, nested = false) => <LessonCard key={lesson.key} askRemove={askRemove} phone={phone} videoLesson={videoKeys.has(lesson.key)} nested={nested} lesson={lesson} number={number(lesson.key)} names={names} value={value} open={open} setOpen={setOpen}
    onChange={onChange} patch={patch} disabled={disabled} problems={problems} context={{ tenantId, files, onFiles, onAddFile }} />;
  const addLessonButton = (section?: string) => <>{([true, false] as const).map((video) => <Button key={String(video)} type="button" variant="outline" className="min-h-11" disabled={value.lessons.length >= maxCourseLessons}
    onClick={() => add(video, section)}>{video ? <Video aria-hidden="true" /> : <FileText aria-hidden="true" />}{t(video ? "addVideoLesson" : "addTextLesson", { label: names.lesson.word })}</Button>)}</>;
  const addSectionButton = (level?: string) => <Button type="button" variant="outline" className="min-h-11" disabled={value.sections.length >= maxSections}
    onClick={() => onChange(addSection(value, { key: partKey("section"), title: "", level: level ?? null }))}><Plus aria-hidden="true" />{t("add", { label: names.section.word })}</Button>;
  const addLevelButton = <Button type="button" variant="outline" className="min-h-11" disabled={value.levels.length >= maxLevels}
    onClick={() => onChange(addLevel(value, { key: partKey("level"), title: "" }))}><Plus aria-hidden="true" />{t("add", { label: names.level.word })}</Button>;

  function sectionBlock(key: string) {
    const index = value.sections.findIndex((row) => row.key === key), section = value.sections[index], inputId = `section-title-${key}`;
    const lessons = value.lessons.filter((lesson) => lesson.section === key);
    return <li key={key} data-section className="space-y-3 rounded-lg border p-3 sm:p-4">
      <div className="flex flex-wrap items-start gap-3">
        <Field className="min-w-48 flex-1">
          <FieldLabel htmlFor={inputId} className="sr-only">{t("titleLabel", { label: names.section.word, number: index + 1 })}</FieldLabel>
          <Input id={inputId} className="min-h-11 font-medium" value={section.title} maxLength={120} disabled={disabled} placeholder={t("numbered", { label: names.section.title, number: index + 1 })}
            onChange={(event) => onChange({ ...value, sections: value.sections.map((row) => (row.key === key ? { ...row, title: event.target.value } : row)) })} />
        </Field>
        <MoveButtons label={names.section.word} number={index + 1} disabled={disabled} up={canMoveSection(value, key, -1)} down={canMoveSection(value, key, 1)}
          onMove={(direction) => onChange(moveSection(value, key, direction))} removable={canRemoveSection(value, key)} onRemove={() => onChange(removeSection(value, key))} />
      </div>
      {!structureOnly && lessons.length > 0 && <ol aria-label={t("lessonsIn", { name: sectionName(index + 1, section.title) })} className="space-y-3">{lessons.map((lesson) => card(lesson, true))}</ol>}
      {!structureOnly && !disabled && <div className="flex flex-wrap gap-2">{addLessonButton(key)}</div>}
    </li>;
  }

  let body: React.ReactNode;
  if (structureOnly && !showsStructure(value)) {
    body = !disabled && <div className="flex flex-wrap gap-2">{addSectionButton()}{addLevelButton}</div>;
  } else if (!value.lessons.length && !value.sections.length && !value.levels.length) {
    body = <EmptyState icon={BookOpen} title={t("empty")} size="compact" solid
      action={!disabled ? <div className="flex flex-wrap justify-center gap-2">{addLessonButton()}{addSectionButton()}{addLevelButton}</div> : undefined} />;
  } else if (!showsStructure(value)) {
    // One untitled section and no levels: the original ordered lesson list.
    body = <div className="space-y-3">
      <ol aria-label={t("lessons")} className="space-y-3">{value.lessons.map((lesson) => card(lesson))}</ol>
      {!disabled && <div className="flex flex-wrap gap-2">{addLessonButton()}{addSectionButton()}{addLevelButton}</div>}
    </div>;
  } else if (!value.levels.length) {
    body = <div className="space-y-3">
      <ol aria-label={t("structure")} className="space-y-3">{value.sections.map((row) => sectionBlock(row.key))}</ol>
      {!disabled && <div className="flex flex-wrap gap-2">{addSectionButton()}{addLevelButton}</div>}
    </div>;
  } else {
    body = <div className="space-y-4">
      <ol aria-label={t("structure")} className="space-y-4">{value.levels.map((level, at) => {
        const inputId = `level-title-${level.key}`, sections = value.sections.filter((row) => row.level === level.key);
        const name = level.title.trim() || t("numbered", { label: names.level.title, number: at + 1 });
        return <li key={level.key} data-level><Card className="gap-0 py-0"><CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-start gap-3">
            <Field className="min-w-48 flex-1">
              <FieldLabel htmlFor={inputId} className="sr-only">{t("titleLabel", { label: names.level.word, number: at + 1 })}</FieldLabel>
              <Input id={inputId} className="min-h-11 font-semibold" value={level.title} maxLength={120} disabled={disabled} placeholder={t("numbered", { label: names.level.title, number: at + 1 })}
                onChange={(event) => onChange({ ...value, levels: value.levels.map((row) => (row.key === level.key ? { ...row, title: event.target.value } : row)) })} />
            </Field>
            <MoveButtons label={names.level.word} number={at + 1} disabled={disabled} up={at > 0} down={at < value.levels.length - 1}
              onMove={(direction) => onChange(moveLevel(value, level.key, direction))} removable onRemove={() => onChange(removeLevel(value, level.key))} />
          </div>
          {sections.length > 0 && <ol aria-label={t("sectionsIn", { name })} className="space-y-3">{sections.map((row) => sectionBlock(row.key))}</ol>}
          {!disabled && addSectionButton(level.key)}
        </CardContent></Card></li>;
      })}</ol>
      {!disabled && addLevelButton}
    </div>;
  }
  const namesForm = <FormSection title={t("namesTitle")}>
      <div className="grid gap-4 sm:grid-cols-3">
        {labelKinds.map((kind) => {
          const bad = problems && !validLabel(value.labels[kind]);
          return <Field key={kind} data-invalid={bad ? true : undefined}>
            <FieldLabel htmlFor={`course-label-${kind}`}>{t(`nameLabels.${kind}`)}</FieldLabel>
            <Input id={`course-label-${kind}`} className="min-h-11" value={value.labels[kind]} maxLength={labelLimit} disabled={disabled} placeholder={t(`defaults.${kind}`)}
              aria-invalid={bad ? true : undefined} onChange={(event) => onLabels({ ...value.labels, [kind]: event.target.value })} />
          </Field>;
        })}
      </div>
    </FormSection>;
  // Phones: the course's own names are a row that opens them full screen, so the lessons come first (Harvest Mobile M8).
  return <div className="space-y-6">
    {phone ? <>
      <Button type="button" variant="outline" className="min-h-11 w-full justify-between" onClick={() => setNamesOpen(true)} data-course-names-row="">
        <span className="flex items-center gap-2"><Tags aria-hidden="true" />{t("namesTitle")}</span><ChevronRight aria-hidden="true" /></Button>
      <PhoneDrawer open={namesOpen} onOpenChange={setNamesOpen} size="full" title={t("namesTitle")}><div className="p-4">{namesForm}</div></PhoneDrawer>
    </> : namesForm}
    {body}
  </div>;
}
