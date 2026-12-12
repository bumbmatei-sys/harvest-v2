/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/components/study-progress.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface StudyProgressProps {
  progress: {
    percentage: number;
    points: Array<{ value: number }>;
    message: string;
  };
  /** In the phone drawer, whose own title already says "Your progress": only the percentage badge stays in the card's title. */
  inDrawer?: boolean;
  /** false holds the bar at rest (no timer): the learner has not yet chosen its phone or desktop screen. */
  animate?: boolean;
}

/** The learner's stored progress: the share of published lessons marked complete, the milestones and where they are now. */
export function StudyProgress({ progress, inDrawer = false, animate = true }: StudyProgressProps) {
  const t = useTranslations("CatalogPublic");
  const { percentage, points, message } = progress;
  const [animatedPercentage, setAnimatedPercentage] = useState(0);

  useEffect(() => {
    if (!animate) return;
    const timer = setTimeout(() => {
      setAnimatedPercentage(percentage);
    }, 100);

    return () => clearTimeout(timer);
  }, [percentage, animate]);

  return (
    <Card className="lg:border-border gap-4 border-transparent shadow-none lg:gap-6 lg:shadow-soft" data-study-progress="">
      <CardHeader>
        <CardTitle>
          {!inDrawer && <>{t("yourProgress")}{" "}</>}
          <Badge variant="outline" className={inDrawer ? "tabular-nums" : "ms-1 tabular-nums"} data-progress-percent>
            {t("percentComplete", { percent: percentage })}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="bg-primary/20 relative h-2 w-full overflow-hidden rounded-full" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}
          aria-label={t("percentComplete", { percent: percentage })}>
          <motion.div
            className="bg-primary h-full"
            initial={{ width: 0 }}
            animate={{ width: `${animatedPercentage}%` }}
            transition={{ duration: 1, ease: "easeOut" }}
          />
        </div>
        <div className="flex items-center justify-between" aria-hidden="true">
          {points.map((point, index) => {
            const isReached = percentage >= point.value;
            return (
              <div
                key={index}
                className={`flex size-8 items-center justify-center rounded-full text-xs font-medium ${
                  isReached
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground"
                }`}>
                {point.value}
              </div>
            );
          })}
        </div>
        <p className="bg-muted/50 text-muted-foreground rounded-lg p-3 text-sm tabular-nums">{message}</p>
      </CardContent>
    </Card>
  );
}
