/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/academy/components/courses-list.tsx. Harvest changes: docs/ui-sources.md. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { publicCoverSrc } from "@/lib/catalog";
import { percentComplete } from "@/lib/course-progress";
import { continueHref, courseState, type MyCourse } from "./my-course";

/**
 * Every course of the caller's: from 768px the kit table (course with its cover, progress bar or Not started, Continue or Start); on phones one card per
 * course (Harvest Mobile "Your learning": cover, name, n of m lessons, bar, arrow), each a 44px link.
 */
export function CoursesListTable({ courses }: { courses: MyCourse[] }) {
  const t = useTranslations("MyLearning");
  const cover = (course: MyCourse) => course.hasCover ? publicCoverSrc(course.slug) : null;
  return (
    <Card className="pb-0" data-slot="my-courses">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">{t("coursesTitle")}</h2></CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col p-0 [&_[data-slot=table-container]]:flex-1">
        <ul className="divide-y border-t md:hidden" aria-label={t("coursesTitle")}>
          {courses.map((course) => {
            const progress = percentComplete(course.completed, course.lessons);
            return (
              <li key={course.slug}>
                <Link href={continueHref(course)} prefetch={false} className="hover:bg-muted flex min-h-11 flex-col gap-3 px-(--card-pad) py-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-my-course={course.slug}>
                  <div className="flex items-center gap-3">
                    <CatalogCover src={cover(course)} kind="course" seed={course.slug} className="aspect-video w-16 shrink-0 rounded-md border" />
                    <span className="flex min-w-0 grow flex-col">
                      <strong className="font-medium break-words">{course.title}</strong>
                      <span className="text-muted-foreground text-xs">{t("lessonsDone", { done: course.completed, total: course.lessons })}</span>
                    </span>
                    <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
                  </div>
                  <Progress className="h-1.5" value={progress} aria-label={t("percent", { percent: progress })} />
                </Link>
              </li>
            );
          })}
        </ul>
        <Table className="hidden table-fixed md:table [&_td:first-child]:ps-(--card-pad) [&_td:last-child]:pe-(--card-pad) [&_th:first-child]:ps-(--card-pad) [&_th:last-child]:pe-(--card-pad)">
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.course")}</TableHead>
              <TableHead className="w-24">{t("columns.lessons")}</TableHead>
              <TableHead className="w-56">{t("columns.progress")}</TableHead>
              <TableHead className="w-36"><span className="sr-only">{t("columns.action")}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {courses.map((course) => {
              const progress = percentComplete(course.completed, course.lessons), state = courseState(course);
              return (
                <TableRow key={course.slug}>
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="bg-muted flex w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border">
                        <CatalogCover src={cover(course)} kind="course" seed={course.slug} className="aspect-video w-full" />
                      </div>
                      <div className="truncate font-medium">{course.title}</div>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">{t("lessonsShort", { done: course.completed, total: course.lessons })}</TableCell>
                  <TableCell>
                    {state === "notStarted"
                      ? <span className="text-muted-foreground text-xs">{t("notStarted")}</span>
                      : <div className="flex items-center gap-2">
                        <Progress className="h-2 w-full max-w-40" value={progress} aria-label={t("percent", { percent: progress })} />
                        <span className="text-muted-foreground text-xs tabular-nums">{t("percent", { percent: progress })}</span>
                      </div>}
                  </TableCell>
                  <TableCell>
                    <div className="text-end whitespace-nowrap">
                      <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" asChild>
                        <Link href={continueHref(course)} prefetch={false}>
                          {t(state === "notStarted" ? "start" : state === "completed" ? "review" : "continue")}<span className="sr-only"> {course.title}</span> <ChevronRight aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <div className="text-muted-foreground border-t px-(--card-pad) py-3 text-sm">{t("courses", { count: courses.length })}</div>
      </CardContent>
    </Card>
  );
}
