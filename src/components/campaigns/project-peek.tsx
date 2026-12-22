"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, ClipboardCheck, LayoutGrid, Users, Wallet, type LucideIcon } from "lucide-react";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Progress } from "@/components/ui/progress";

export type PeekProject = { id: string; name: string; summary: string; percent: number | null; archived: boolean };

/**
 * A project from the phone list (navigation reference `projectDetail()`): the progress card, then Overview, Tasks, Team and Budget, each opening that
 * tab of the project's page, and Add task for members who may change campaigns. An archived project is read only and has no boards or team.
 */
export function ProjectPeek({ root, project, open, writable, onClose, onLeave }: {
  root: string; project: PeekProject | null; open: boolean; writable: boolean; onClose: () => void; /** A row is taking the reader to the full page. */ onLeave: () => void;
}) {
  const t = useTranslations("Campaigns"), tabs = useTranslations("CampaignProject.tabs"), shell = useTranslations("ComponentsAppShell");
  const rows: { id: string; icon: LucideIcon }[] = [{ id: "overview", icon: LayoutGrid },
    ...(project?.archived ? [] : [{ id: "tasks", icon: ClipboardCheck }, { id: "team", icon: Users }]), { id: "budget", icon: Wallet }];
  const href = (tab: string) => tab === "overview" ? `${root}/${project!.id}` : `${root}/${project!.id}?tab=${tab}`;
  return <PhoneSheet open={open && !!project} onOpenChange={(next) => { if (!next) onClose(); }}>
    {project && <PhoneSheetContent title={project.name} closeLabel={shell("phoneBack")} data-project-peek="" className="overflow-y-auto">
      <div className="shrink-0 rounded-[15px] border bg-card p-[15px]">
        <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-[550]">{t("peekProgress")}</h3>
          {project.percent !== null && <Badge variant="secondary">{t("peekPercent", { percent: project.percent })}</Badge>}</div>
        {project.percent !== null && <Progress value={project.percent} aria-label={t("percentComplete", { percent: project.percent })} className="mt-3 h-[5px] bg-muted" />}
        <p className="mt-2 text-[13px] text-muted-foreground">{project.summary}</p>
      </div>
      <div role="list" className="mt-3 shrink-0">
        {rows.map(({ id, icon: Icon }) => <div key={id} role="listitem">
          <Item asChild size="sm" className="min-h-14 w-full flex-nowrap rounded-none px-0 py-2">
            <Link href={href(id)} replace onClick={onLeave} data-no-route-skeleton="" data-project-row={id}>
              <ItemMedia><Icon className="size-5" aria-hidden="true" /></ItemMedia>
              <ItemContent><ItemTitle>{tabs(id as "overview")}</ItemTitle></ItemContent>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </Item>
        </div>)}
      </div>
      {writable && !project.archived && <Button asChild size="lg" className="mt-auto h-12 w-full shrink-0 rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90">
        <Link href={`${href("tasks")}&create=campaignTask`} replace onClick={onLeave} data-no-route-skeleton="">{t("peekAddTask")}</Link></Button>}
    </PhoneSheetContent>}
  </PhoneSheet>;
}
