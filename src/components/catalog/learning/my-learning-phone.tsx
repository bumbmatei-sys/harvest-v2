/** Harvest-owned composition, no kit code: ChipRow (product-list5), the tables12 search InputGroup, Progress, CatalogCover and the shared EmptyState (empty-state15). Notes: docs/ui-sources.md, Harvest Mobile FA-6. */
"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, ListVideo, Play, Search } from "lucide-react";

import { ChipRow } from "@/components/discover/discover-chips";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { EmptyState } from "@/components/empty-state";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import { publicCoverSrc } from "@/lib/catalog";
import { percentComplete } from "@/lib/course-progress";
import { cn } from "@/lib/utils";
import { continueHref, courseState, type MyCourse } from "./my-course";

type Filter = "all" | "inProgress" | "completed";
type Preview = { lessons: { id: string; title: string }[]; completed: string[] };
const coursePage = (slug: string) => `/courses/${encodeURIComponent(slug)}/learn`;

/**
 * The first lessons of a course, read when the row is opened (the learner's own content read), each a link to its lesson, then the course screen.
 * Nothing is read until the person asks.
 */
function CoursePreview({ course }: { course: MyCourse }) {
  const t = useTranslations("MyLearning.phone"), request = useRequest();
  const [preview, setPreview] = useState<Preview | null>(null), [failed, setFailed] = useState(false);
  async function load(open: boolean) {
    if (!open || preview) return;
    setFailed(false);
    const result = await request<Preview>(`/api/catalog/${encodeURIComponent(course.slug)}/content`, { method: "GET" });
    if (result.ok) setPreview({ lessons: result.data.lessons, completed: result.data.completed ?? [] }); else setFailed(true);
  }
  const done = new Set(preview?.completed ?? []);
  return <Collapsible onOpenChange={(open) => void load(open)} data-course-preview="">
    <div className="flex items-center justify-between gap-3">
      <CollapsibleTrigger className="group -ms-2 inline-flex min-h-11 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <ListVideo aria-hidden="true" className="size-4" />{t("lessons", { count: course.lessons })}<span className="sr-only">{` ${course.title}`}</span>
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <Link href={continueHref(course)} prefetch={false} className="-me-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {t(courseState(course) === "completed" ? "review" : "continue")}<span className="sr-only">{` ${course.title}`}</span><ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </div>
    <CollapsibleContent className="space-y-1 pb-2">
      {!preview && !failed && <div className="flex min-h-11 items-center justify-center"><Spinner decorative size="sm" /></div>}
      {failed && <p role="alert" className="py-2 text-sm text-destructive">{t("previewFailed")}</p>}
      {preview?.lessons.slice(0, 3).map((lesson, index) => <Link key={lesson.id} href={`${coursePage(course.slug)}?lesson=${lesson.id}`} prefetch={false} data-preview-lesson=""
        className="flex min-h-11 items-center gap-3 rounded-lg px-1 py-1.5 outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span aria-hidden="true" className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg text-xs tabular-nums", done.has(lesson.id) ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
          {done.has(lesson.id) ? <Check className="size-4" /> : String(index + 1).padStart(2, "0")}
        </span>
        <span className="min-w-0 flex-1 text-sm break-words">{lesson.title}</span>
        {done.has(lesson.id) && <span className="sr-only">{t("done")}</span>}
      </Link>)}
      {preview && <Link href={coursePage(course.slug)} prefetch={false} className="flex min-h-11 items-center justify-between rounded-md px-1 text-sm font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {t("seeCourse")}<ArrowRight aria-hidden="true" className="size-4" />
      </Link>}
    </CollapsibleContent>
  </Collapsible>;
}

/** One course: cover tile, title and where the person is, the bar, then the lessons preview and Continue. */
function CourseRow({ course }: { course: MyCourse }) {
  const t = useTranslations("MyLearning"), p = useTranslations("MyLearning.phone");
  const progress = percentComplete(course.completed, course.lessons), state = courseState(course);
  return <li className="space-y-3 border-b py-4 last:border-b-0" data-learning-course={course.slug}>
    <Link href={coursePage(course.slug)} prefetch={false} className="flex min-h-11 items-center gap-3 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <CatalogCover src={course.hasCover ? publicCoverSrc(course.slug) : null} kind="course" className="size-12 shrink-0 overflow-hidden rounded-xl" />
      <span className="flex min-w-0 flex-1 flex-col">
        <strong className="font-medium break-words">{course.title}</strong>
        <span className="text-sm text-muted-foreground">{p("line", { done: course.completed, total: course.lessons, state: t(state === "notStarted" ? "notStarted" : state) })}</span>
      </span>
    </Link>
    <Progress className="h-1.5" value={progress} aria-label={t("percent", { percent: progress })} />
    <CoursePreview course={course} />
  </li>;
}

/**
 * My learning on phones (Harvest Mobile "Your learning"): the counts line, the course to pick up, All / In progress / Completed, a search over the
 * person's own courses, then one row per course whose lessons open in place. Only the person's own courses and counts are shown.
 */
export function MyLearningPhone({ courses }: { courses: MyCourse[] }) {
  const t = useTranslations("MyLearning"), p = useTranslations("MyLearning.phone");
  const [filter, setFilter] = useState<Filter>("all"), [query, setQuery] = useState("");
  const lessonsDone = courses.reduce((sum, course) => sum + course.completed, 0);
  const finished = courses.filter((course) => courseState(course) === "completed").length;
  const resume = courses.find((course) => course.lessons > 0 && courseState(course) !== "completed");
  const needle = query.trim().toLocaleLowerCase();
  const visible = courses.filter((course) => (filter === "all" || courseState(course) === filter) && (!needle || course.title.toLocaleLowerCase().includes(needle)));
  const chip = (id: Filter, label: string) => ({ id, label, active: filter === id, onSelect: () => setFilter(id) });
  return <div className="space-y-4" data-learning-phone="">
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" data-learning-stats="">
      {[p("statCourses", { count: courses.length }), p("statLessons", { count: lessonsDone }), p("statFinished", { count: finished })].map((text) =>
        <span key={text}>{text}</span>)}
    </p>
    {resume && filter === "all" && !needle && <Link href={continueHref(resume)} prefetch={false} data-learning-resume=""
      className="flex min-h-11 items-center gap-3 rounded-2xl border bg-card p-4 shadow-soft outline-none transition-colors hover:bg-muted/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted"><Play className="size-5" /></span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{p("resume")}</span>
        <strong className="font-medium break-words">{resume.title}</strong>
        <span className="text-sm text-muted-foreground">{t("lessonsDone", { done: resume.completed, total: resume.lessons })}</span>
      </span>
      <ArrowUpRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
    </Link>}
    <ChipRow label={p("filters")} labelHidden chips={[chip("all", p("all")), chip("inProgress", t("inProgress")), chip("completed", t("completed"))]} />
    <InputGroup className="h-11 rounded-xl shadow-soft">
      <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      <InputGroupInput type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={p("search")} aria-label={p("search")} />
    </InputGroup>
    {visible.length
      ? <ul aria-label={t("coursesTitle")}>{visible.map((course) => <CourseRow key={course.slug} course={course} />)}</ul>
      : <EmptyState illustration={needle ? "emptySearch" : "emptyCourses"} title={p("noMatch")} headingLevel={2} size="compact" />}
  </div>;
}
