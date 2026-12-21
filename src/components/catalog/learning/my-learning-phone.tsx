"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/empty-state";
import { PersonalRowList } from "@/components/personal/personal-row-list";
import { courseState, type MyCourse } from "./my-course";

type Filter = "all" | "inProgress" | "completed";
const coursePage = (slug: string) => `/courses/${encodeURIComponent(slug)}/learn`;

/**
 * My learning on phones, as the navigation reference draws it: a filled search, the filters, then a row per course (the Learning tile, the title, where the person is as
 * the subtitle, a chevron) that opens the course. Only the person's own courses are shown.
 */
export function MyLearningPhone({ courses }: { courses: MyCourse[] }) {
  const t = useTranslations("MyLearning"), p = useTranslations("MyLearning.phone");
  const [filter, setFilter] = useState<Filter>("all");
  const chip = (id: Filter, label: string) => ({ id, label, active: filter === id, onSelect: () => setFilter(id) });
  const rows = courses.filter((course) => filter === "all" || courseState(course) === filter).map((course) => {
    const state = courseState(course);
    return { id: course.slug, title: course.title, subtitle: p("line", { done: course.completed, total: course.lessons, state: t(state === "notStarted" ? "notStarted" : state) }), href: coursePage(course.slug), data: { "data-learning-course": course.slug } };
  });
  return <div data-learning-phone="">
    <PersonalRowList app="learning" rows={rows} placeholder={p("search")} searchLabel={p("search")}
      chips={{ label: p("filters"), chips: [chip("all", p("all")), chip("inProgress", t("inProgress")), chip("completed", t("completed"))] }}
      empty={<EmptyState illustration="emptyCourses" title={p("noMatch")} headingLevel={2} size="compact" />} noMatch={<EmptyState illustration="emptySearch" title={p("noMatch")} headingLevel={2} size="compact" />} />
  </div>;
}
