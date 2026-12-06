/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/course-detail/page.tsx. Harvest changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, BarChart3, BookOpen, List } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneDrawer } from "@/components/phone-drawer";

import { InstructorSection } from "@/components/catalog/learner/instructor-section";
import { CourseContent } from "@/components/catalog/learner/course-content";
import { StudyProgress } from "@/components/catalog/learner/study-progress";
import { CourseModules, type ModuleGroup } from "@/components/catalog/learner/course-modules";

import { CatalogCover } from "@/components/catalog/catalog-cover";
import { CourseResources } from "@/components/catalog/course-resources";
import { EmptyState } from "@/components/empty-state";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { LessonComplete, LessonNote } from "@/components/catalog/lesson-progress";
import { percentComplete } from "@/lib/course-progress";
import { labelOr, type CourseLabels } from "@/lib/course-structure";
import { validVideo, type LessonVideo } from "@/lib/lesson-video";

export type LearnerLesson = { id: string; title: string; body: unknown; sectionId?: string; video?: LessonVideo | null };
/** The published structure: only the levels and sections that hold a published lesson arrive, in course order. */
export type LearnerStructure = { labels?: Partial<CourseLabels>; levels?: { id: string; title: string }[]; sections?: { id: string; levelId: string | null; title: string }[] };

type Group = { key: string; heading: string | null; lessons: { lesson: LearnerLesson; index: number }[] };
type Band = { key: string; heading: string | null; groups: Group[] };
/**
 * Lessons grouped by level and section for the module list. Headings use the course's own titles, or its label and number ("Week 2"). A course that
 * is one untitled section (and every course before 0130) shows the plain list with no headings.
 */
function grouped(lessons: LearnerLesson[], structure: LearnerStructure, names: { level: string; section: string }): Band[] {
  const sections = structure.sections ?? [], levels = structure.levels ?? [];
  const headed = levels.length > 0 || sections.length > 1 || sections.some((row) => row.title.trim() !== "");
  const groupOf = (id: string, index: number, title: string): Group => ({ key: id, heading: headed ? title.trim() || `${names.section} ${index + 1}` : null,
    lessons: lessons.flatMap((lesson, at) => (lesson.sectionId === id ? [{ lesson, index: at }] : [])) });
  const known = new Set(sections.map((row) => row.id));
  const loose = lessons.flatMap((lesson, index) => (!lesson.sectionId || !known.has(lesson.sectionId) ? [{ lesson, index }] : []));
  const bands: Band[] = levels.length
    ? levels.map((level, at) => ({ key: level.id, heading: level.title.trim() || `${names.level} ${at + 1}`,
      groups: sections.flatMap((row, index) => (row.levelId === level.id ? [groupOf(row.id, index, row.title)] : [])) }))
    : [{ key: "course", heading: null, groups: sections.map((row, index) => groupOf(row.id, index, row.title)) }];
  if (loose.length) bands.push({ key: "loose", heading: null, groups: [{ key: "loose", heading: null, lessons: loose }] });
  return bands.map((band) => ({ ...band, groups: band.groups.filter((group) => group.lessons.length) })).filter((band) => band.groups.length);
}

/** The kit's module rows, one group per section; a level's title sits over its first section. */
function moduleGroups(bands: Band[], current: string, done: ReadonlySet<string>): ModuleGroup[] {
  return bands.flatMap((band) => band.groups.map((group, at) => ({ key: `${band.key}:${group.key}`, heading: group.heading, level: at === 0 ? band.heading : null,
    modules: group.lessons.map(({ lesson, index }) => ({ id: lesson.id, number: index + 1, title: lesson.title, video: validVideo(lesson.video),
      completed: done.has(lesson.id), current: lesson.id === current })) })));
}

/** The module list, and the course's Resources beside it (read only while that tab is open, so every download link is fresh). */
function SidePanel({ slug, children }: { slug: string; children: React.ReactNode }) {
  const t = useTranslations("CatalogPublic"), [tab, setTab] = useState<"lessons" | "resources">("lessons");
  return <Tabs value={tab} onValueChange={(value) => setTab(value as "lessons" | "resources")} className="min-w-0 gap-4">
    <TabsList aria-label={t("viewLabel")}><TabsTrigger value="lessons">{t("lessons")}</TabsTrigger><TabsTrigger value="resources">{t("resources")}</TabsTrigger></TabsList>
    <TabsContent value="lessons" className="min-w-0">{children}</TabsContent>
    <TabsContent value="resources" className="min-w-0">{tab === "resources" && <CourseResources slug={slug} title={t("resources")} />}</TabsContent>
  </Tabs>;
}

/**
 * The enrolled learner's course view, the kit's course detail: a title row; the lesson on the left (a video lesson opens with the player, then the
 * ministry and the course's about; a text lesson is one reading column); on the right the learner's progress and the course's lessons, which phones open
 * from the title row (progress in a bottom drawer, lessons in a side sheet). Previous and next move one lesson. Only published lessons arrive.
 */
export function CourseLearner({ slug, title, lessons, currentId, structure = {}, completed = [], notes = [], coverSrc = null, host = null, summary = "", link = "" }: {
  slug: string; title: string; lessons: LearnerLesson[]; currentId: string; structure?: LearnerStructure; completed?: string[]; notes?: { lessonId: string; body: string }[];
  /** The published cover route, only when the course has a cover. */ coverSrc?: string | null;
  /** The ministry that runs the course, when known. */ host?: string | null; summary?: string; /** The course page's address, for Share. */ link?: string;
}) {
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set(completed));
  const [progressOpen, setProgressOpen] = useState(false);
  const doneCount = lessons.filter((lesson) => done.has(lesson.id)).length;
  const mark = (id: string, on: boolean) => setDone((current) => { const next = new Set(current); if (on) next.add(id); else next.delete(id); return next; });
  const t = useTranslations("CatalogPublic"), s = useTranslations("Catalog.structure");
  const names = { level: labelOr(structure.labels?.level, s("defaults.level")), section: labelOr(structure.labels?.section, s("defaults.section")) };
  const lessonWord = labelOr(structure.labels?.lesson, s("defaults.lesson"));
  const index = Math.max(0, lessons.findIndex((lesson) => lesson.id === currentId)), lesson = lessons[index];
  if (!lesson) return <EmptyState icon={BookOpen} title={t("noLessons")} />;
  const previous = lessons[index - 1], next = lessons[index + 1], href = (id: string) => `/courses/${slug}/learn?lesson=${id}`;
  const place = t("place", { label: lessonWord, current: index + 1, total: lessons.length });
  const progress = { percentage: percentComplete(doneCount, lessons.length), points: [{ value: 25 }, { value: 50 }, { value: 75 }, { value: 100 }], message: place };
  const modules = { groups: moduleGroups(grouped(lessons, structure, names), lesson.id, done), completedCount: doneCount, totalCount: lessons.length };
  const video = validVideo(lesson.video) ? lesson.video : null;

  const lessonBody = <>
    <CourseResources key={`files-${lesson.id}`} slug={slug} lessonId={lesson.id} title={t("lessonFiles")} />
    <LessonComplete key={`complete-${lesson.id}`} slug={slug} lesson={lesson.id} completed={done.has(lesson.id)} onChange={(on) => mark(lesson.id, on)} />
    <LessonNote key={`note-${lesson.id}`} slug={slug} lesson={lesson.id} initial={notes.find((note) => note.lessonId === lesson.id)?.body ?? ""} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      {previous ? <Button asChild variant="outline" className="min-h-11"><Link href={href(previous.id)}><ArrowLeft aria-hidden="true" />{t("previous")}</Link></Button> : <span />}
      {next ? <Button asChild className="min-h-11"><Link href={href(next.id)}>{t("next")}<ArrowRight aria-hidden="true" /></Link></Button> : <span />}
    </div>
  </>;

  return (
    <div className="mx-auto max-w-7xl space-y-4 lg:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <CatalogCover src={coverSrc} kind="course" className="size-11 shrink-0 rounded-lg border lg:size-12" />
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground"><Link href={`/courses/${slug}`} className="underline-offset-4 hover:underline">{t("backToCourse")}</Link></p>
            <h1 className="text-xl font-bold tracking-tight break-words lg:text-2xl">{title}</h1>
          </div>
        </div>
        <div className="flex shrink-0 gap-2 lg:hidden">
          <Button variant="outline" size="sm" className="size-11" aria-label={t("yourProgress")} onClick={() => setProgressOpen(true)}>
            <BarChart3 aria-hidden="true" />
          </Button>
          <PhoneDrawer open={progressOpen} onOpenChange={setProgressOpen} title={t("yourProgress")} data-learner-progress-drawer="">
            <StudyProgress progress={progress} inDrawer />
          </PhoneDrawer>

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="size-11" aria-label={t("lessons")}>
                <List aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto pt-10 sm:max-w-md">
              <SheetTitle className="sr-only">{t("lessons")}</SheetTitle>
              <div className="p-4"><SidePanel slug={slug}><CourseModules data={modules} href={href} /></SidePanel></div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        <article aria-labelledby="lesson-title" className="min-w-0 space-y-4 lg:col-span-2 lg:space-y-6" data-lesson-kind={video ? "video" : "text"}>
          {video ? <>
            <LessonVideoPlayer key={lesson.id} video={video} title={lesson.title} />
            <Card className="shadow-soft">
              <CardHeader>
                <p className="text-sm text-muted-foreground tabular-nums lg:hidden">{place}</p>
                <CardTitle><h2 id="lesson-title" className="text-xl font-semibold break-words">{lesson.title}</h2></CardTitle>
              </CardHeader>
              <CardContent><RichTextView doc={lesson.body} /></CardContent>
            </Card>
            {lessonBody}
            {host && <InstructorSection instructor={{ name: host, role: t("hostRole") }} link={link} />}
            <CourseContent data={{ about: summary }} />
          </> : (
            <div className="mx-auto w-full max-w-2xl space-y-4 lg:space-y-6">
              <header className="space-y-2">
                <p className="text-sm text-muted-foreground tabular-nums">{place}</p>
                <h2 id="lesson-title" className="text-2xl font-semibold tracking-tight break-words">{lesson.title}</h2>
              </header>
              <div className="leading-relaxed"><RichTextView doc={lesson.body} /></div>
              {lessonBody}
            </div>
          )}
        </article>

        <aside className="hidden min-w-0 space-y-4 lg:col-span-1 lg:block lg:space-y-6">
          <StudyProgress progress={progress} />
          <SidePanel slug={slug}><CourseModules data={modules} href={href} /></SidePanel>
        </aside>
      </div>
    </div>
  );
}
