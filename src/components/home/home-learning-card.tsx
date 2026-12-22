"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { percentComplete } from "@/lib/course-progress";
import { continueHref, type MyCourse } from "@/components/catalog/learning/my-course";
import { HomeTile } from "./home-group";

/**
 * Continue learning on the personal Home (founder navigation mockup): one compact card, the Learning tile, the course title over "Lesson N · title", a chevron,
 * then the progress bar and "N of M lessons". The whole card is one link to the next lesson.
 */
export function HomeLearningCard({ course }: { course: MyCourse }) {
  const t = useTranslations("PersonalHome.body"), percent = percentComplete(course.completed, course.lessons);
  return (
    <Link href={continueHref(course)} prefetch={false} data-home-continue="" className="bg-card hover:bg-muted/40 my-1 block rounded-[15px] border p-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:my-0 lg:rounded-none lg:border-0 lg:bg-transparent lg:px-0 lg:py-2">
      <span className="flex items-center gap-[11px]">
        <HomeTile app="learning" size="lg" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-[600]">{course.title}</span>
          <span className="text-muted-foreground mt-[3px] block truncate text-xs">{course.nextLessonTitle ? t("lessonLine", { number: course.completed + 1, title: course.nextLessonTitle }) : t("lessonsDone", { done: course.completed, total: course.lessons })}</span>
        </span>
        <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0 rtl:rotate-180" />
      </span>
      <span role="progressbar" aria-label={course.title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="bg-muted mt-3 mb-1.5 block h-[5px] overflow-hidden rounded-[5px]">
        <i className="bg-primary block h-full rounded-[5px]" style={{ width: `${percent}%` }} /></span>
      <span className="text-muted-foreground text-xs">{t("lessonsDone", { done: course.completed, total: course.lessons })}</span>
    </Link>
  );
}
