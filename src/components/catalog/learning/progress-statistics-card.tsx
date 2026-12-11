/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/academy/components/progress-statistics-card.tsx. Harvest changes: docs/ui-sources.md. */
import { CalendarCheck2Icon, CalendarClockIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { percentComplete } from "@/lib/course-progress";
import { courseState, type MyCourse } from "./my-course";

/** The caller's own figures: average completion across their courses, and how many are in progress and completed (with their share of all). */
export function ProgressStatisticsCard({ courses }: { courses: MyCourse[] }) {
  const t = useTranslations("MyLearning");
  const total = courses.length;
  const average = total ? Math.round(courses.reduce((sum, course) => sum + percentComplete(course.completed, course.lessons), 0) / total) : 0;
  const count = (state: ReturnType<typeof courseState>) => courses.filter((course) => courseState(course) === state).length;
  const stats = [
    {
      label: t("inProgress"),
      count: count("inProgress"),
      icon: CalendarClockIcon,
      iconClass: "bg-warning/10 text-warning",
      indicatorClass: "[&>[data-slot=progress-indicator]]:bg-warning"
    },
    {
      label: t("completed"),
      count: count("completed"),
      icon: CalendarCheck2Icon,
      iconClass: "bg-success/10 text-success",
      indicatorClass: "[&>[data-slot=progress-indicator]]:bg-success"
    }
  ];

  return (
    <Card className="h-full" data-slot="progress-statistics">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">{t("statsTitle")}</h2></CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="space-y-1 py-2 text-center">
          <div className="text-muted-foreground text-sm">{t("average")}</div>
          <div className="text-4xl font-semibold tabular-nums" data-average-completion="">{t("percent", { percent: average })}</div>
        </div>
        <div className="space-y-3">
          {stats.map((stat) => {
            const percent = percentComplete(stat.count, total);
            return (
            <div key={stat.label} className="rounded-lg border p-4">
              <div className="flex items-center gap-3">
                <div
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-full",
                    stat.iconClass
                  )}
                  aria-hidden="true">
                  <stat.icon className="size-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{stat.label}</div>
                  <div className="text-muted-foreground text-xs">{t("courses", { count: stat.count })}</div>
                </div>
                <span className="text-muted-foreground text-sm tabular-nums">{t("percent", { percent })}</span>
              </div>
              <Progress
                className={cn("mt-3 h-1.5", stat.indicatorClass)}
                value={percent}
                aria-label={t("shareOf", { label: stat.label, percent })}
              />
            </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
