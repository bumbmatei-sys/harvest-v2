"use client";
import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { startersFor, unticked } from "@/lib/campaign-starters";
import type { DraftView, WizardForm } from "@/lib/campaign-wizard-form";

/** What the project starts with: the tasks and milestones of its type and departments, each one unticked or kept, within the plan's room for tasks. */
export function StarterList({ form, draft, skipped, onSkipped }: { form: WizardForm; draft: DraftView; /** Starter items the person unticked. */ skipped: readonly string[]; onSkipped: (keys: string[]) => void }) {
  const t = useTranslations("CampaignWizard"), tr = useTranslations("CampaignWizard.review"), ts = useTranslations("CampaignStarters");
  const starters = startersFor(form.type, form.leaders.departments), room = draft.taskRoom, offeredTasks = starters.filter((item) => !item.milestone);
  const off = unticked(starters, skipped, room), full = room != null && offeredTasks.filter((item) => !off.includes(item.key)).length >= room;
  return <div className="space-y-3" data-wizard-starters="">
    {room != null && offeredTasks.length > room && <p className="text-sm font-medium" data-starter-room="">{tr("starterRoom", { tasks: offeredTasks.length, room })}</p>}
    <ul className="grid gap-1">{starters.map((item) => <li key={item.key}>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <Checkbox className="relative max-lg:after:absolute max-lg:after:-inset-[14px]" checked={!off.includes(item.key)} disabled={full && !item.milestone && off.includes(item.key)}
          onCheckedChange={(value) => onSkipped(value === true ? off.filter((key) => key !== item.key) : [...off, item.key])} />
        <span className="min-w-0 flex-1 break-words">{ts(item.key as "kickoff")}<span className="block text-xs text-muted-foreground">{item.milestone ? tr("milestoneIn", { department: t(`departments.${item.department}`) }) : t(`departments.${item.department}`)}</span></span>
      </label></li>)}</ul>
  </div>;
}
