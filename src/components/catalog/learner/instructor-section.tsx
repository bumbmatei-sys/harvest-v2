/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/components/instructor-section.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Share2 } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { firstCharacter } from "@/lib/initials";

interface Instructor {
  name: string;
  role: string;
}

interface InstructorSectionProps {
  instructor: Instructor;
  /** The course page's address, for Share. */
  link: string;
}

/** The ministry that runs the course, with Share (the course page's link). */
export function InstructorSection({ instructor, link }: InstructorSectionProps) {
  const t = useTranslations("CatalogPublic"), [sharing, setSharing] = useState(false);
  return (
    <Card data-course-host="">
      <CardContent>
        <div className="flex items-center gap-4">
          <Avatar className="size-12" aria-hidden="true">
            <AvatarFallback>{firstCharacter(instructor.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold break-words">{instructor.name}</h3>
            <p className="text-muted-foreground text-sm">{instructor.role}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="size-11 lg:size-8" aria-label={t("shareCourse")} onClick={() => setSharing(true)}>
              <Share2 aria-hidden="true" />
            </Button>
          </div>
        </div>
      </CardContent>
      <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={t("shareCourse")} />
    </Card>
  );
}
