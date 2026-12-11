/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/courses/components/course-modules.tsx. Harvest changes: docs/ui-sources.md. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check, Play, Pause, FileText } from "lucide-react";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface Module {
  id: string;
  number: number;
  title: string;
  video: boolean;
  completed: boolean;
  current: boolean;
}
/** A level or section heading over its lessons; `null` headings are the plain list of a course with no structure. */
export type ModuleGroup = { key: string; heading: string | null; level?: string | null; modules: Module[] };

interface CourseModulesProps {
  data: {
    groups: ModuleGroup[];
    completedCount: number;
    totalCount: number;
  };
  href: (id: string) => string;
}

/** The ordered lessons with their completion, under the course's own level and section headings; each row opens its lesson. */
export function CourseModules({ data, href }: CourseModulesProps) {
  const t = useTranslations("CatalogPublic");
  const { groups, completedCount, totalCount } = data;
  const row = (module: Module) => (
    <li key={module.id}>
      <Link
        href={href(module.id)}
        aria-current={module.current ? "step" : undefined}
        data-lesson-link=""
        className={cn(
          "flex min-h-11 items-center gap-3 rounded-lg border p-3 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50",
          module.current && "border-primary bg-primary/5",
          !module.current && "border-border"
        )}>
        {module.completed ? (
          <div aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success text-primary-foreground">
            <Check className="size-4" />
          </div>
        ) : module.current ? (
          <div aria-hidden="true" className="bg-primary text-primary-foreground flex size-8 shrink-0 items-center justify-center rounded-full">
            <Pause className="size-4" />
          </div>
        ) : (
          <div aria-hidden="true" className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-full">
            {module.video ? <Play className="size-4" /> : <FileText className="size-4" />}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words">{module.title}</p>
          <p className="text-muted-foreground text-sm">{t(module.video ? "videoLesson" : "textLesson", { number: module.number })}</p>
        </div>
        {module.completed && <span className="sr-only">{t("completeMark")}</span>}
      </Link>
    </li>
  );
  return (
    <Card className="lg:border-border gap-4 border-transparent shadow-none lg:gap-6 lg:shadow-soft max-lg:bg-transparent max-lg:ring-0" data-course-modules="">
      <CardHeader>
        <CardTitle>{t("courseCompletion")}</CardTitle>
        <CardAction>
          <span className="text-muted-foreground text-sm tabular-nums">
            {t("completedOf", { done: completedCount, total: totalCount })}
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="max-lg:bg-transparent max-lg:ring-0 max-lg:shadow-none">
        <nav aria-label={t("lessons")} className="space-y-4">
          {groups.map((group) => (
            <div key={group.key} className="space-y-2">
              {group.level && <h3 className="text-sm font-semibold break-words" data-learner-level="">{group.level}</h3>}
              {group.heading ? (
                <section aria-label={group.heading} data-learner-section="" className="space-y-2">
                  <h4 className="text-sm font-medium text-muted-foreground break-words">{group.heading}</h4>
                  <ol className="space-y-2">{group.modules.map(row)}</ol>
                </section>
              ) : <ol className="space-y-2">{group.modules.map(row)}</ol>}
            </div>
          ))}
        </nav>
      </CardContent>
    </Card>
  );
}
