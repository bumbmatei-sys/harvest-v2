/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/academy/components/learning-path-card.tsx. Harvest changes: docs/ui-sources.md. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Play } from "lucide-react";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { percentComplete } from "@/lib/course-progress";
import { continueHref, type MyCourse } from "@/components/catalog/learning/my-course";

/**
 * The personal Home's continue card (prototype `.hv-continue`, FA-8): the most recent course with lessons left as one card, its small "pick up" line
 * and corner arrow over the title, the progress bar, then the lessons done with Continue. The whole card is one link to the next lesson.
 */
export function ContinueLearningCard({ course }: { course: MyCourse }) {
  const t = useTranslations("MyLearning"), home = useTranslations("PersonalHome");
  const percent = percentComplete(course.completed, course.lessons);
  return (
    <Card data-slot="learning-path" data-home-continue="" className="relative gap-4 rounded-2xl transition-colors hover:bg-muted/40">
      <CardHeader className="gap-2">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{home("pickUp")}</p>
        <CardTitle className="text-lg font-semibold break-words">
          <h3>
            <Link href={continueHref(course)} prefetch={false} className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50">{course.title}</Link>
          </h3>
        </CardTitle>
        <CardAction>
          <ArrowUpRight className="text-muted-foreground size-4" aria-hidden="true" />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        <Progress value={percent} aria-label={t("percent", { percent })} />
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className="text-muted-foreground">{t("lessonsDone", { done: course.completed, total: course.lessons })}</span>
          <span aria-hidden="true" className="inline-flex items-center gap-1.5 font-medium"><Play className="size-4" />{home("continue")}</span>
        </div>
      </CardContent>
    </Card>
  );
}
