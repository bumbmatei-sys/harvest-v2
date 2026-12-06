/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/components/course-content.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CourseContentProps {
  data: {
    about: string;
  };
  /** Inside the side panel's About tab the tab names it, so the heading is for screen readers only. */
  inTab?: boolean;
}

/** About this course: the course summary, shortened with Show more when it is long. */
export function CourseContent({ data, inTab = false }: CourseContentProps) {
  const t = useTranslations("CatalogPublic");
  const { about } = data;
  const [isExpanded, setIsExpanded] = useState(false);
  const previewLength = 200;
  const shouldTruncate = about.length > previewLength;
  const displayText = isExpanded || !shouldTruncate ? about : `${about.slice(0, previewLength)}…`;

  if (!about.trim()) return null;
  return (
    <div className="space-y-6" data-course-about="">
      <section>
        <h2 className={inTab ? "sr-only" : "mb-3 text-lg font-semibold"}>{t("aboutCourse")}</h2>
        <p className="text-muted-foreground leading-relaxed whitespace-pre-line break-words">{displayText}</p>
        {shouldTruncate && (
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 min-h-11 lg:min-h-8"
            aria-expanded={isExpanded}
            onClick={() => setIsExpanded(!isExpanded)}>
            {isExpanded ? t("showLess") : t("showMore")}
            <ChevronDown
              aria-hidden="true"
              className={`ml-1 transition-transform motion-reduce:transition-none ${isExpanded ? "rotate-180" : ""}`}
            />
          </Button>
        )}
      </section>
    </div>
  );
}
