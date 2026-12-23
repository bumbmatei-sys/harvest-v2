"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Compass, GraduationCap, Package } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { PageChips } from "@/components/shell/page-chips";
import { PersonalRowList } from "@/components/personal/personal-row-list";
import { courseState, type MyCourse } from "./my-course";

type Filter = "all" | "recent" | "inProgress" | "completed";
/** "Recent" is a course the person was in during the last 30 days. */
const recent = (course: MyCourse) => Date.now() - Date.parse(course.lastActivity) <= 30 * 86_400_000;
const coursePage = (slug: string) => `/courses/${encodeURIComponent(slug)}/learn`;

/**
 * My learning on phones, as the navigation reference draws it: a filled search, the filters, then a row per course (the Learning tile, the title, where the person is as
 * the subtitle, a chevron) that opens the course. Only the person's own courses are shown.
 */
export function MyLearningPhone({ courses }: { courses: MyCourse[] }) {
  const t = useTranslations("MyLearning"), p = useTranslations("MyLearning.phone"), nav = useTranslations("ComponentsAppShell");
  const [filter, setFilter] = useState<Filter>("all");
  const chip = (id: Filter, label: string) => ({ id, label, active: filter === id, onSelect: () => setFilter(id) });
  const rows = courses.filter((course) => filter === "all" || (filter === "recent" ? recent(course) : courseState(course) === filter)).map((course) => {
    const state = courseState(course);
    return { id: course.slug, title: course.title, subtitle: p("line", { done: course.completed, total: course.lessons, state: t(state === "notStarted" ? "notStarted" : state) }), href: coursePage(course.slug), data: { "data-learning-course": course.slug } };
  });
  return <div data-learning-phone="">
    <PersonalRowList app="learning" title={t("title")} moreTitle={nav("phoneApps.learning")} rows={rows} placeholder={p("searchPlaceholder")} searchLabel={p("search")}
      // One Library tile covers courses and resources, so each names the other in its menu.
      more={[{ id: "resources", label: nav("phoneResources"), icon: Package, href: "/account/resources" }, { id: "explore", label: t("explore"), icon: Compass, href: "/discover?type=course" }]}
      chips={{ label: p("filters"), chips: [chip("all", p("all")), chip("recent", p("recent")), chip("inProgress", t("inProgress")), chip("completed", t("completed"))] }}
      empty={courses.length === 0 ? <EmptyState illustration="emptyCourses" title={t("empty")} headingLevel={2} action={<Button asChild className="min-h-11"><Link href="/discover?type=course">{t("explore")}</Link></Button>} />
        : <EmptyState icon={GraduationCap} title={p("noMatch")} headingLevel={2} size="compact" />} noMatch={<EmptyState icon={GraduationCap} title={p("noMatch")} headingLevel={2} size="compact" />} />
  </div>;
}
