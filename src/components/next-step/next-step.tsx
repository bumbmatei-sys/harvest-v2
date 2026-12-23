"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarPlus, Clock, DollarSign, PiggyBank, Plus, UserRound, UsersRound, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { QuickEvent } from "@/components/quick-create/quick-event";
import { QuickFundraiser } from "@/components/quick-create/quick-fundraiser";
import { quickKey } from "@/components/quick-create/project-field";
import { QuickGift } from "@/components/quick-create/quick-gift";
import { QuickResume } from "@/components/quick-create/quick-resume";
import { QuickTask } from "@/components/quick-create/quick-task";
import type { NextStepAction } from "@/lib/next-step";
import { cn } from "@/lib/utils";

const icons: Record<NextStepAction["kind"], LucideIcon> = { followUp: Clock, reminder: Clock, gift: DollarSign, event: CalendarPlus, fundraiser: PiggyBank, volunteers: UsersRound, person: UserRound };

/** The form a chosen action opens, over the current page: the existing quick-create sheets with the record's context filled in. Nothing is sent. */
export function NextStepForm({ tenantId, action, onClose }: { tenantId: string; action: NextStepAction; onClose: () => void }) {
  const t = useTranslations("QuickCreate");
  if (action.kind === "followUp" || action.kind === "reminder") return <QuickTask kind={action.kind} tenantId={tenantId} person={action.kind === "followUp" ? action.person : undefined} what={action.what} how={action.kind === "followUp" ? action.how : undefined} onClose={onClose} />;
  if (action.kind === "gift") return <QuickGift tenantId={tenantId} person={action.person} onClose={onClose} />;
  if (action.kind === "event") return <QuickResume draftKey={quickKey(tenantId, "event", action.project)} title={t("eventTitle")} onClose={onClose}><QuickEvent tenantId={tenantId} canLinkProject={action.project !== undefined} project={action.project} onClose={onClose} /></QuickResume>;
  if (action.kind === "fundraiser") return <QuickResume draftKey={quickKey(tenantId, "fundraiser", action.project)} title={t("fundraiserTitle")} onClose={onClose}><QuickFundraiser tenantId={tenantId} project={action.project} onClose={onClose} /></QuickResume>;
  return null;
}

/**
 * "Next step" on a record (workflows PRD, contextual actions): the things that usually follow from it. A form opens over the page and closing it leaves
 * you where you were; a link carries `?from=` so the other screen can bring you back. The page passes only what this member may do.
 */
export function NextStep({ tenantId, actions, className }: { tenantId: string; actions: NextStepAction[]; className?: string }) {
  const t = useTranslations("NextStep");
  const [open, setOpen] = useState<NextStepAction | null>(null);
  if (!actions.length) return null;
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button type="button" variant="outline" className={cn("min-h-11", className)} data-next-step=""><Plus aria-hidden="true" />{t("button")}</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {actions.map((action) => {
          const Icon = icons[action.kind], label = t(`actions.${action.label}`);
          return "href" in action
            ? <DropdownMenuItem key={action.label} asChild className="min-h-11"><Link href={action.href} prefetch={false}><Icon aria-hidden="true" />{label}</Link></DropdownMenuItem>
            : <DropdownMenuItem key={action.label} className="min-h-11" onSelect={() => setOpen(action)}><Icon aria-hidden="true" />{label}</DropdownMenuItem>;
        })}
      </DropdownMenuContent>
    </DropdownMenu>
    {open && <NextStepForm tenantId={tenantId} action={open} onClose={() => setOpen(null)} />}
  </>;
}
