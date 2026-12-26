/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/course-detail/page.tsx. Harvest changes: docs/ui-sources.md. */
"use client";
import "@/components/docs/docs-prose.css";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ArrowRight, BarChart3, BookOpen, List, ListOrdered, NotebookPen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhoneDrawer } from "@/components/phone-drawer";
import { PillRow } from "@/components/phone-nav/page-pills";

import { InstructorSection } from "@/components/catalog/learner/instructor-section";
import { CourseContent } from "@/components/catalog/learner/course-content";
import { StudyProgress } from "@/components/catalog/learner/study-progress";
import { CourseModules, type ModuleGroup } from "@/components/catalog/learner/course-modules";

import { LeaveCourse } from "@/components/catalog/leave-course";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { CourseResources } from "@/components/catalog/course-resources";
import { EmptyState } from "@/components/empty-state";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { LessonComplete, LessonNote, type LessonDrafts } from "@/components/catalog/lesson-progress";
import { percentComplete } from "@/lib/course-progress";
import { labelOr, type CourseLabels } from "@/lib/course-structure";
import { validVideo, type LessonVideo } from "@/lib/lesson-video";
import { PhoneCourse, PhoneLesson, type PhoneCourseTab } from "@/components/catalog/learner/phone-learner";

const phoneQuery = "(max-width: 1023px)";
function subscribeViewport(callback: () => void) {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
/**
 * Which learner screen this viewport gets: "phone" below 1024px, "desktop" from 1024px, and null on the server and during hydration, when it is not
 * known yet. While it is null the desktop learner renders as before but starts nothing (no lesson-file read, no progress animation), so a phone
 * that first receives the desktop markup fires no desktop effect before it switches to the phone screen (FA-6 review).
 */
function useLearnerViewport() {
  return useSyncExternalStore(subscribeViewport, () => (window.matchMedia(phoneQuery).matches ? "phone" : "desktop"), () => null);
}

export type LearnerLesson = { id: string; title: string; body: unknown; sectionId?: string; video?: LessonVideo | null; scripture?: string | null; outline?: string[] | null };
/** The lesson's views under the player (or at the top of a reading lesson); Outline exists only when the lesson has one. */
export type LessonView = "overview" | "outline" | "notes";
export const lessonViews = (lesson: Pick<LearnerLesson, "outline">): LessonView[] => (lesson.outline?.length ? ["overview", "outline", "notes"] : ["overview", "notes"]);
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

type SideTab = "lessons" | "resources" | "about";
/**
 * The module list, the course's Resources (read only while that tab is open, so every download link is fresh) and About (the course description, left out
 * when the course has none).
 */
function SidePanel({ slug, summary, children }: { slug: string; summary: string; children: React.ReactNode }) {
  const t = useTranslations("CatalogPublic"), [tab, setTab] = useState<SideTab>("lessons");
  return <Tabs value={tab} onValueChange={(value) => setTab(value as SideTab)} className="min-w-0 gap-4">
    <TabsList aria-label={t("viewLabel")}>
      <TabsTrigger value="lessons">{t("lessons")}</TabsTrigger><TabsTrigger value="resources">{t("resources")}</TabsTrigger>
      {summary.trim() && <TabsTrigger value="about">{t("about")}</TabsTrigger>}
    </TabsList>
    <TabsContent value="lessons" className="min-w-0">{children}</TabsContent>
    <TabsContent value="resources" className="min-w-0">{tab === "resources" && <CourseResources slug={slug} title={t("resources")} />}</TabsContent>
    {summary.trim() && <TabsContent value="about" className="min-w-0"><CourseContent data={{ about: summary }} inTab /></TabsContent>}
  </Tabs>;
}

/** Overview: the lesson's text, its files and, when it has one, its Scripture. */
function LessonOverview({ slug, lesson, ready }: { slug: string; lesson: LearnerLesson; /** false until the screen is chosen: the lesson files are read only then. */ ready: boolean }) {
  const t = useTranslations("CatalogPublic");
  return <div className="space-y-4 lg:space-y-6" data-lesson-overview="">
    <div className="leading-relaxed"><RichTextView doc={lesson.body} format="doc" /></div>
    {lesson.scripture && <section aria-labelledby={`scripture-${lesson.id}`} className="space-y-2 rounded-xl border-s-4 border-primary/40 bg-muted/40 px-4 py-3" data-lesson-scripture="">
      <h3 id={`scripture-${lesson.id}`} className="text-sm font-semibold">{t("scripture")}</h3>
      <p className="leading-relaxed whitespace-pre-line break-words">{lesson.scripture}</p>
    </section>}
    {ready && <CourseResources key={`files-${lesson.id}`} slug={slug} lessonId={lesson.id} title={t("lessonFiles")} />}
  </div>;
}

/**
 * The enrolled learner's course view, the kit's course detail: a title row; the lesson on the left (a video lesson opens with the player; a text lesson
 * is one reading column), then the lesson's view pill (Overview, Outline when it has one, Notes), complete, previous and next, and the ministry; on the
 * right the learner's progress and the Lessons, Resources and About tabs, which phones open from the title row (progress in a bottom drawer, the tabs in a
 * side sheet). Only published lessons arrive.
 */
export function CourseLearner({ slug, userId, closed = false, title, lessons, currentId, view = "overview", structure = {}, completed = [], notes = [], coverSrc = null, host = null, summary = "", link = "", lessonChosen = false }: {
  slug: string; /** The signed-in learner, for "Leave course". */ userId: string; /** It has a price now: leaving cannot be undone by joining again. */ closed?: boolean; title: string; lessons: LearnerLesson[]; currentId: string; /** The open lesson view (`?view=`); an Outline the lesson does not have opens Overview. */ view?: string; structure?: LearnerStructure; completed?: string[]; notes?: { lessonId: string; body: string }[];
  /** The published cover route, only when the course has a cover. */ coverSrc?: string | null;
  /** The ministry that runs the course, when known. */ host?: string | null; summary?: string; /** The course page's address, for Share. */ link?: string;
  /** Phones (FA-6): the address named a lesson, so the lesson screen opens; otherwise the course screen. Desktop always shows the lesson. */ lessonChosen?: boolean;
}) {
  const viewport = useLearnerViewport(), phone = viewport === "phone", ready = viewport !== null;
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set(completed));
  const [progressOpen, setProgressOpen] = useState(false);
  const [drafts] = useState<LessonDrafts>(() => new Map());
  const doneCount = lessons.filter((lesson) => done.has(lesson.id)).length;
  const mark = (id: string, on: boolean) => setDone((current) => { const next = new Set(current); if (on) next.add(id); else next.delete(id); return next; });
  const t = useTranslations("CatalogPublic"), s = useTranslations("Catalog.structure");
  const names = { level: labelOr(structure.labels?.level, s("defaults.level")), section: labelOr(structure.labels?.section, s("defaults.section")) };
  const lessonWord = labelOr(structure.labels?.lesson, s("defaults.lesson"));
  const index = Math.max(0, lessons.findIndex((lesson) => lesson.id === currentId)), lesson = lessons[index];
  // Phones (FA-6): the course screen, full screen, when no lesson was asked for (also when the course has no lessons yet).
  if (phone && (!lessonChosen || !lesson)) {
    const continueId = lesson ? (lessons.find((item) => !done.has(item.id)) ?? lessons[0]).id : null;
    const courseModules = { groups: moduleGroups(grouped(lessons, structure, names), lesson?.id ?? "", done), completedCount: doneCount, totalCount: lessons.length };
    const courseTab: PhoneCourseTab = view === "about" || view === "resources" ? view : "lessons";
    return <PhoneCourse slug={slug} menu={<LeaveCourse phone slug={slug} userId={userId} closed={closed} />} title={title} summary={summary} host={host} link={link} coverSrc={coverSrc} modules={courseModules} notes={notes}
      lessonTitles={new Map(lessons.map((item) => [item.id, item.title]))} tab={courseTab} continueId={continueId} />;
  }
  if (!lesson) return <EmptyState illustration="emptyCourses" icon={BookOpen} title={t("noLessons")} />;
  const previous = lessons[index - 1], next = lessons[index + 1], href = (id: string) => `/courses/${slug}/learn?lesson=${id}`;
  const place = t("place", { label: lessonWord, current: index + 1, total: lessons.length });
  const progress = { percentage: percentComplete(doneCount, lessons.length), points: [{ value: 25 }, { value: 50 }, { value: 75 }, { value: 100 }], message: place };
  const modules = { groups: moduleGroups(grouped(lessons, structure, names), lesson.id, done), completedCount: doneCount, totalCount: lessons.length };
  const video = validVideo(lesson.video) ? lesson.video : null;
  const views = lessonViews(lesson), open: LessonView = (views as string[]).includes(view) ? view as LessonView : "overview";
  const viewHref = (id: LessonView) => `${href(lesson.id)}${id === "overview" ? "" : `&view=${id}`}`;
  const viewIcons = { overview: BookOpen, outline: ListOrdered, notes: NotebookPen } as const;
  if (phone) return <PhoneLesson drafts={drafts} slug={slug} courseTitle={title} lesson={lesson} video={video} place={place}
    position={t("position", { current: index + 1, total: lessons.length })} views={views} open={open} previousId={previous?.id ?? null} nextId={next?.id ?? null}
    completed={done.has(lesson.id)} onComplete={(on) => mark(lesson.id, on)} note={notes.find((note) => note.lessonId === lesson.id)?.body ?? ""} modules={modules} />;

  // The lesson's view pill (the free app's page pill row), the open view, then complete, previous and next, and the ministry that runs the course.
  const lessonBody = <>
    <PillRow id={`lesson-${lesson.id}`} label={t("lessonViews")} className="w-fit max-w-full" scroll={false}
      items={views.map((id) => ({ id, href: viewHref(id), label: t(id), icon: viewIcons[id], active: id === open }))} />
    <div data-lesson-view={open}>
      {open === "overview" && <LessonOverview slug={slug} lesson={lesson} ready={ready} />}
      {open === "outline" && <ol className="list-decimal space-y-2 ps-6 leading-relaxed marker:text-muted-foreground" aria-label={t("outline")} data-lesson-outline="">
        {(lesson.outline ?? []).map((point, at) => <li key={at} className="break-words ps-1">{point}</li>)}
      </ol>}
      {open === "notes" && <LessonNote drafts={drafts} key={`note-${lesson.id}`} slug={slug} lesson={lesson.id} initial={notes.find((note) => note.lessonId === lesson.id)?.body ?? ""} />}
    </div>
    <LessonComplete key={`complete-${lesson.id}`} slug={slug} lesson={lesson.id} completed={done.has(lesson.id)} onChange={(on) => mark(lesson.id, on)} />
    <div className="flex flex-wrap items-center justify-between gap-3">
      {previous ? <Button asChild variant="outline" className="min-h-11"><Link href={href(previous.id)}><ArrowLeft aria-hidden="true" />{t("previous")}</Link></Button> : <span />}
      {next ? <Button asChild className="min-h-11"><Link href={href(next.id)}>{t("next")}<ArrowRight aria-hidden="true" /></Link></Button> : <span />}
    </div>
    {host && <InstructorSection instructor={{ name: host, role: t("hostRole") }} link={link} />}
  </>;

  return (
    <div className="mx-auto max-w-7xl space-y-4 lg:space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <CatalogCover src={coverSrc} kind="course" seed={slug} className="size-11 shrink-0 rounded-lg border lg:size-12" />
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground"><Link href={`/courses/${slug}`} className="underline-offset-4 hover:underline">{t("backToCourse")}</Link></p>
            <h1 className="text-xl font-bold tracking-tight break-words lg:text-2xl">{title}</h1>
          </div>
        </div>
        <div className="flex shrink-0 gap-2">
          <div className="flex gap-2 lg:hidden">
          <Button variant="outline" size="sm" className="size-11" aria-label={t("yourProgress")} onClick={() => setProgressOpen(true)}>
            <BarChart3 aria-hidden="true" />
          </Button>
          <PhoneDrawer open={progressOpen} onOpenChange={setProgressOpen} title={t("yourProgress")} data-learner-progress-drawer="">
            <StudyProgress progress={progress} inDrawer animate={ready} />
          </PhoneDrawer>

          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="sm" className="size-11" aria-label={t("lessons")}>
                <List aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-full overflow-y-auto pt-10 sm:max-w-md">
              <SheetTitle className="sr-only">{t("lessons")}</SheetTitle>
              <div className="p-4"><SidePanel slug={slug} summary={summary}><CourseModules data={modules} href={href} /></SidePanel></div>
            </SheetContent>
          </Sheet>
          </div>
          <LeaveCourse slug={slug} userId={userId} closed={closed} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-6">
        <article aria-labelledby="lesson-title" className="min-w-0 space-y-4 lg:col-span-2 lg:space-y-6" data-lesson-kind={video ? "video" : "text"}>
          {video ? <>
            <LessonVideoPlayer key={lesson.id} video={video} title={lesson.title} />
            <header className="space-y-1">
              <p className="text-sm text-muted-foreground tabular-nums lg:hidden">{place}</p>
              <h2 id="lesson-title" className="text-xl font-semibold break-words">{lesson.title}</h2>
            </header>
            {lessonBody}
          </> : (
            <div className="mx-auto w-full max-w-2xl space-y-4 lg:space-y-6">
              <header className="space-y-2">
                <p className="text-sm text-muted-foreground tabular-nums">{place}</p>
                <h2 id="lesson-title" className="text-2xl font-semibold tracking-tight break-words">{lesson.title}</h2>
              </header>
              {lessonBody}
            </div>
          )}
        </article>

        <aside className="hidden min-w-0 space-y-4 lg:col-span-1 lg:block lg:space-y-6">
          <StudyProgress progress={progress} animate={ready} />
          <SidePanel slug={slug} summary={summary}><CourseModules data={modules} href={href} /></SidePanel>
        </aside>
      </div>
    </div>
  );
}
