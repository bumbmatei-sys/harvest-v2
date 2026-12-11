/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/academy/components/learning-path-card.tsx. Harvest changes: docs/ui-sources.md. */
import { GitBranch } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { percentComplete } from "@/lib/course-progress";
import { continueHref, type MyCourse } from "./my-course";

/** Continue learning: the caller's courses with lessons left (most recent activity first, at most three), each a link to the next lesson. */
export function LearningPathCard({ courses }: { courses: MyCourse[] }) {
  const t = useTranslations("MyLearning");
  const paths = courses.filter((course) => course.lessons > 0 && course.completed < course.lessons).slice(0, 3);

  return (
    <Card className="h-full" data-slot="learning-path">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">{t("continueTitle")}</h2></CardTitle>
        <CardAction>
          <GitBranch className="text-muted-foreground size-4" aria-hidden="true" />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {paths.length === 0 && <p className="text-muted-foreground text-sm">{t("allDone")}</p>}
        {paths.map((path) => (
          <Link
            key={path.slug}
            href={continueHref(path)}
            prefetch={false}
            className="hover:bg-muted block min-h-11 rounded-md border p-4 transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <div className="space-y-2">
              <div className="text-lg font-semibold break-words">{path.title}</div>
              <Progress
                value={percentComplete(path.completed, path.lessons)}
                aria-label={t("percent", { percent: percentComplete(path.completed, path.lessons) })}
              />
              <p className="text-muted-foreground text-xs">
                {t("lessonsDone", { done: path.completed, total: path.lessons })}
              </p>
            </div>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}
