/** Harvest-owned composition, no kit code: PhoneDetailHeader and PhoneRoundButton (button-group15), PillRow (scroll-shadow11), Progress, PhoneDrawer (drawer1) with CourseModules (course detail, admin dashboard), CourseResources (list-block13), InstructorSection and CourseContent. Notes: docs/ui-sources.md, Harvest Mobile FA-6. */
"use client";
import "@/components/docs/docs-prose.css";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, BookOpen, Check, ChevronLeft, ChevronRight, Folder, Info, ListOrdered, ListVideo, NotebookPen, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PhoneDrawer } from "@/components/phone-drawer";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PillRow } from "@/components/phone-nav/page-pills";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { CourseResources } from "@/components/catalog/course-resources";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { LessonComplete, LessonNote, type LessonDrafts } from "@/components/catalog/lesson-progress";
import { CourseContent } from "@/components/catalog/learner/course-content";
import { CourseModules, type ModuleGroup } from "@/components/catalog/learner/course-modules";
import { InstructorSection } from "@/components/catalog/learner/instructor-section";
import { EmptyState } from "@/components/empty-state";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { percentComplete } from "@/lib/course-progress";
import type { LessonVideo } from "@/lib/lesson-video";
import { cn } from "@/lib/utils";
import { goUp } from "@/lib/go-up";

type Lesson = { id: string; title: string; body: unknown; scripture?: string | null; outline?: string[] | null };
type Note = { lessonId: string; body: string };
type Modules = { groups: ModuleGroup[]; completedCount: number; totalCount: number };
const top = "phone-header-curve sticky top-0 z-30 -mx-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80";
const footer = "fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur";

/** The kind line of a lesson: Video or Reading with its outline icon. */
function KindLine({ video, className }: { video: boolean; className?: string }) {
  const t = useTranslations("CatalogPublic.phone"), Icon = video ? Play : BookOpen;
  return <span className={cn("inline-flex items-center gap-1.5 text-sm text-muted-foreground", className)}><Icon aria-hidden="true" className="size-4" />{t(video ? "video" : "reading")}</span>;
}

export type PhoneCourseTab = "lessons" | "about" | "resources";
/**
 * The course screen on phones (Harvest Mobile "Your course"): back to My learning, the cover tile, the ministry, title, description and lesson count,
 * the learner's progress, then Lessons (numbered rows under the course's own headings), About and Resources, the learner's own notes on this course,
 * and Continue learning fixed at the bottom. Full screen: no top bar pill and no dock.
 */
export function PhoneCourse({ slug, menu, title, summary, host, link, coverSrc, modules, notes, lessonTitles, tab, continueId }: {
  slug: string; /** The course's "…". */ menu?: React.ReactNode; title: string; summary: string; host: string | null; link: string; coverSrc: string | null; modules: Modules; notes: Note[];
  lessonTitles: Map<string, string>; tab: PhoneCourseTab; continueId: string | null;
}) {
  const t = useTranslations("CatalogPublic"), p = useTranslations("CatalogPublic.phone"), router = useRouter();
  const base = `/courses/${slug}/learn`, lessonHref = (id: string, view?: string) => `${base}?lesson=${id}${view ? `&view=${view}` : ""}`;
  const { completedCount: done, totalCount: total } = modules, percent = percentComplete(done, total);
  const tabs = [{ id: "lessons", icon: ListVideo, label: t("lessons") }, { id: "about", icon: Info, label: t("about") }, { id: "resources", icon: Folder, label: t("resources") }] as const;
  const notesShown = notes.filter((note) => note.body.trim() && lessonTitles.has(note.lessonId)).slice(0, 2);
  return <div className="space-y-5" data-phone-course="">
    <div className={top}><PhoneDetailHeader title={p("yourCourse")} backLabel={p("backToLearning")} onBack={() => goUp(router, "/account/learning")} action={menu} /></div>
    <header className="space-y-3">
      <CatalogCover src={coverSrc} kind="course" seed={slug} className="size-14 overflow-hidden rounded-2xl" />
      {host && <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{host}</p>}
      <h1 className="text-2xl font-semibold tracking-tight break-words">{title}</h1>
      {summary.trim() && <p className="line-clamp-3 leading-relaxed text-muted-foreground">{summary}</p>}
      <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"><ListVideo aria-hidden="true" className="size-4" />{p("lessonCount", { count: total })}</p>
    </header>
    <section aria-label={t("yourProgress")} className="space-y-3 rounded-2xl bg-muted/60 p-4" data-phone-course-progress="">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span>{p("progressLine", { done, total })}</span><strong className="tabular-nums">{p("percent", { percent })}</strong>
      </div>
      <Progress className="h-1.5" value={percent} aria-label={t("percentComplete", { percent })} />
    </section>
    <PillRow id="course-tabs" label={p("courseViews")} className="w-fit max-w-full" scroll={false}
      items={tabs.map((item) => ({ id: item.id, label: item.label, icon: item.icon, active: item.id === tab, href: item.id === "lessons" ? base : `${base}?view=${item.id}` }))} />
    <div data-phone-course-tab={tab}>
      {tab === "lessons" && (total ? <nav aria-label={t("lessons")} className="space-y-4">
        {modules.groups.map((group) => <div key={group.key} className="space-y-1">
          {group.level && <h2 className="pt-2 text-sm font-semibold break-words">{group.level}</h2>}
          {group.heading && <h3 className="text-sm font-medium text-muted-foreground break-words">{group.heading}</h3>}
          <ol className="divide-y">
            {group.modules.map((module) => <li key={module.id}>
              <Link href={lessonHref(module.id)} prefetch={false} data-lesson-row="" aria-current={module.current ? "step" : undefined}
                className="flex min-h-11 items-center gap-3 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl text-sm tabular-nums", module.completed ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
                  {module.completed ? <Check className="size-4" /> : String(module.number).padStart(2, "0")}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium break-words">{module.title}</span>
                  <KindLine video={module.video} />
                </span>
                {module.completed && <span className="sr-only">{t("completeMark")}</span>}
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>)}
          </ol>
        </div>)}
      </nav> : <EmptyState icon={BookOpen} title={t("noLessons")} size="compact" headingLevel={2} />)}
      {tab === "about" && <div className="space-y-4">
        {summary.trim() && <CourseContent data={{ about: summary }} inTab />}
        {host && <InstructorSection instructor={{ name: host, role: t("hostRole") }} link={link} />}
      </div>}
      {tab === "resources" && <CourseResources slug={slug} title={t("resources")} />}
    </div>
    {tab === "lessons" && notesShown.length > 0 && <section aria-labelledby="course-notes" className="space-y-1" data-phone-course-notes="">
      <div className="flex items-center justify-between gap-3">
        <h2 id="course-notes" className="font-medium">{p("courseNotes")}</h2>
        <Link href="/account/notes" prefetch={false} className="-me-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {p("seeAll")}<ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      <ul className="divide-y">{notesShown.map((note) => <li key={note.lessonId}>
        <Link href={lessonHref(note.lessonId, "notes")} prefetch={false} className="flex min-h-11 items-start gap-3 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <NotebookPen aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-sm font-medium break-words">{lessonTitles.get(note.lessonId)}</span>
            <span className="line-clamp-2 text-sm text-muted-foreground break-words">{note.body}</span>
          </span>
        </Link>
      </li>)}</ul>
    </section>}
    {continueId && <div className={footer} data-phone-course-footer="">
      <Button asChild className="h-11 w-full rounded-full"><Link href={lessonHref(continueId)} prefetch={false}><Play aria-hidden="true" />{p(done === 0 ? "start" : done >= total ? "review" : "continue")}</Link></Button>
    </div>}
  </div>;
}

export type PhoneLessonView = "overview" | "outline" | "notes";
/**
 * The lesson screen on phones (Harvest Mobile lesson): back to the course, "Lesson 2 of 3" and the lessons list; the course and place, the title and kind,
 * the video when the lesson has one, the views (Lesson, Outline when it has one, Notes), and previous, Mark complete and next fixed at the bottom.
 */
export function PhoneLesson({ drafts, slug, courseTitle, lesson, video, place, position, views, open, previousId, nextId, completed, onComplete, note, modules }: {
  drafts: LessonDrafts; slug: string; courseTitle: string; lesson: Lesson; video: LessonVideo | null; place: string; position: string; views: PhoneLessonView[]; open: PhoneLessonView;
  previousId: string | null; nextId: string | null; completed: boolean; onComplete: (on: boolean) => void; note: string; modules: Modules;
}) {
  const t = useTranslations("CatalogPublic"), p = useTranslations("CatalogPublic.phone"), router = useRouter();
  const [listOpen, setListOpen] = useState(false);
  const base = `/courses/${slug}/learn`, href = (id: string) => `${base}?lesson=${id}`;
  const viewHref = (id: PhoneLessonView) => `${href(lesson.id)}${id === "overview" ? "" : `&view=${id}`}`;
  const icons = { overview: BookOpen, outline: ListOrdered, notes: NotebookPen } as const;
  const side = "flex size-11 shrink-0 items-center justify-center rounded-full border bg-card outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
  return <article aria-labelledby="lesson-title" className="space-y-5" data-phone-lesson="" data-lesson-kind={video ? "video" : "text"}>
    <div className={top}>
      <PhoneDetailHeader title={place} backLabel={p("backToCourse")} onBack={() => goUp(router, base)}
        action={<PhoneRoundButton label={t("lessons")} onClick={() => setListOpen(true)} data-lesson-list-button=""><ListVideo aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>} />
    </div>
    <PhoneDrawer open={listOpen} onOpenChange={setListOpen} title={t("lessons")} data-lesson-list-drawer="">
      <div className="px-4 pb-4"><CourseModules data={modules} href={href} /></div>
    </PhoneDrawer>
    <header className="space-y-2">
      <p className="text-sm text-muted-foreground break-words">{p("courseLine", { course: courseTitle, position })}</p>
      <h1 id="lesson-title" className="text-2xl font-semibold tracking-tight break-words">{lesson.title}</h1>
      <KindLine video={!!video} />
    </header>
    {video && <LessonVideoPlayer key={lesson.id} video={video} title={lesson.title} />}
    <PillRow id={`lesson-${lesson.id}`} label={t("lessonViews")} className="w-fit max-w-full" scroll={false}
      items={views.map((id) => ({ id, href: viewHref(id), label: id === "overview" ? p("lesson") : t(id), icon: icons[id], active: id === open }))} />
    <div data-lesson-view={open}>
      {open === "overview" && <div className="space-y-4" data-lesson-overview="">
        <div className="leading-relaxed"><RichTextView doc={lesson.body} format="doc" /></div>
        {lesson.scripture && <section aria-labelledby={`scripture-${lesson.id}`} className="space-y-2 rounded-xl border-s-4 border-primary/40 bg-muted/40 px-4 py-3" data-lesson-scripture="">
          <h2 id={`scripture-${lesson.id}`} className="text-sm font-semibold">{t("scripture")}</h2>
          <p className="leading-relaxed whitespace-pre-line break-words">{lesson.scripture}</p>
        </section>}
        <CourseResources key={`files-${lesson.id}`} slug={slug} lessonId={lesson.id} title={t("lessonFiles")} />
      </div>}
      {open === "outline" && <ol className="list-decimal space-y-2 ps-6 leading-relaxed marker:text-muted-foreground" aria-label={t("outline")} data-lesson-outline="">
        {(lesson.outline ?? []).map((point, at) => <li key={at} className="break-words ps-1">{point}</li>)}
      </ol>}
      {open === "notes" && <LessonNote drafts={drafts} key={`note-${lesson.id}`} slug={slug} lesson={lesson.id} initial={note} />}
    </div>
    <div className={footer} data-phone-lesson-footer="">
      {previousId ? <Link href={href(previousId)} prefetch={false} aria-label={t("previous")} className={side}><ChevronLeft aria-hidden="true" className="size-5" /></Link> : <span className="size-11 shrink-0" />}
      <LessonComplete key={`complete-${lesson.id}`} compact slug={slug} lesson={lesson.id} completed={completed} onChange={onComplete} />
      {nextId ? <Link href={href(nextId)} prefetch={false} aria-label={t("next")} className={side}><ChevronRight aria-hidden="true" className="size-5" /></Link> : <span className="size-11 shrink-0" />}
    </div>
  </article>;
}
