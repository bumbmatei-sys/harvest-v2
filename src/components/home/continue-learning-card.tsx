/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/academy/components/learning-path-card.tsx. Harvest changes: docs/ui-sources.md. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowUpRight, Play } from "lucide-react";

import { CatalogCover } from "@/components/catalog/catalog-cover";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { publicCoverSrc } from "@/lib/catalog";
import { percentComplete } from "@/lib/course-progress";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { seriesIndex } from "@/lib/personal-home";
import { cn } from "@/lib/utils";
import { continueHref, type MyCourse } from "@/components/catalog/learning/my-course";

/**
 * The personal Home's continue card (prototype `.hv-continue`, FA-8): the most recent course with lessons left as one card, its small "pick up" line
 * and corner arrow over the course's cover (lessons have no picture of their own) and title, the progress bar, then the lessons done with Continue.
 * Without a cover the tile is the course's initial tinted in the series colours. The whole card is one link to the next lesson.
 */
export function ContinueLearningCard({ course }: { course: MyCourse }) {
  const t = useTranslations("MyLearning"), home = useTranslations("PersonalHome");
  const percent = percentComplete(course.completed, course.lessons), tone = sectionAccentClasses[sectionAccent(seriesIndex(course.title))];
  return (
    <Card data-slot="learning-path" data-home-continue="" className="relative gap-4 rounded-2xl transition-colors hover:bg-muted/40">
      <CardHeader className="gap-2">
        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{home("pickUp")}</p>
        <div className="flex min-w-0 items-center gap-3">
          <CatalogCover src={course.hasCover ? publicCoverSrc(course.slug) : null} kind="course" className="size-14 shrink-0 rounded-xl border"
            fallback={<span aria-hidden="true" data-continue-tile="" className={cn("flex size-14 shrink-0 items-center justify-center rounded-xl text-lg font-semibold", tone.soft, tone.icon)}>{[...course.title.trim()][0]?.toLocaleUpperCase()}</span>} />
          <CardTitle className="min-w-0 text-lg font-semibold break-words">
            <h3>
              <Link href={continueHref(course)} prefetch={false} className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50">{course.title}</Link>
            </h3>
          </CardTitle>
        </div>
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
