"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarPlus, Clock, DollarSign, Ellipsis, FolderOpen, PiggyBank, Plus, UserRound, UsersRound, type LucideIcon } from "lucide-react";

import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { QuickEvent } from "@/components/quick-create/quick-event";
import { QuickFundraiser } from "@/components/quick-create/quick-fundraiser";
import { InvitePerson } from "@/components/volunteers/invite-person";
import { quickKey } from "@/components/quick-create/project-field";
import { QuickGift } from "@/components/quick-create/quick-gift";
import { QuickResume } from "@/components/quick-create/quick-resume";
import { QuickTask } from "@/components/quick-create/quick-task";
import type { NextStepAction } from "@/lib/next-step";
import { cn } from "@/lib/utils";

const icons: Record<NextStepAction["kind"], LucideIcon> = { followUp: Clock, reminder: Clock, gift: DollarSign, event: CalendarPlus, fundraiser: PiggyBank, volunteers: UsersRound, person: UserRound, serve: UsersRound };

/** The form a chosen action opens, over the current page: the existing quick-create sheets with the record's context filled in. Nothing is sent. */
export function NextStepForm({ tenantId, action, onClose }: { tenantId: string; action: NextStepAction; onClose: () => void }) {
  const t = useTranslations("QuickCreate");
  if (action.kind === "followUp" || action.kind === "reminder") return <QuickTask kind={action.kind} tenantId={tenantId} person={action.kind === "followUp" ? action.person : undefined} what={action.what} how={action.kind === "followUp" ? action.how : undefined} onClose={onClose} />;
  if (action.kind === "serve") return <InvitePerson tenantId={tenantId} contactId={action.contactId} initialProject={action.initialProject} person={action.person} email={action.email} link={action.link} pickProject={action.pickProject} onClose={onClose} />;
  if (action.kind === "gift") return <QuickGift tenantId={tenantId} person={action.person} onClose={onClose} />;
  if (action.kind === "event") return <QuickResume draftKey={quickKey(tenantId, "event", action.project)} title={t("eventTitle")} onClose={onClose}><QuickEvent tenantId={tenantId} canLinkProject={action.project !== undefined} project={action.project} onClose={onClose} /></QuickResume>;
  if (action.kind === "fundraiser") return <QuickResume draftKey={quickKey(tenantId, "fundraiser", action.project)} title={t("fundraiserTitle")} onClose={onClose}><QuickFundraiser tenantId={tenantId} project={action.project} onClose={onClose} /></QuickResume>;
  return null;
}

/** The chosen actions as menu entries: in the "Next step" menu, or first in a page's own ••• on a phone. */
export function NextStepItems({ actions, onPick }: { actions: NextStepAction[]; onPick: (action: NextStepAction) => void }) {
  const t = useTranslations("NextStep");
  return actions.map((action) => {
    const Icon = action.kind === "serve" && action.pickProject ? FolderOpen : icons[action.kind], label = t(`actions.${action.label}`);
    return "href" in action
      ? <DropdownMenuItem key={action.label} asChild className="min-h-11"><Link href={action.href} prefetch={false}><Icon aria-hidden="true" />{label}</Link></DropdownMenuItem>
      : <DropdownMenuItem key={action.label} className="min-h-11" onSelect={() => onPick(action)}><Icon aria-hidden="true" />{label}</DropdownMenuItem>;
  });
}

/**
 * "Next step" on a record (workflows PRD, contextual actions): the things that usually follow from it. A form opens over the page and closing it leaves
 * you where you were; a link carries `?from=` so the other screen can bring you back. The page passes only what this member may do.
 * `phone` gives a page without its own ••• menu one in the phone's top bar, instead of the button; `phone.more` adds the page's other entries to it.
 */
export function NextStep({ tenantId, actions, className, phone }: { tenantId: string; actions: NextStepAction[]; className?: string; phone?: { more?: React.ReactNode; /** Only these go in the phone menu, when the page already shows the others. */ actions?: NextStepAction[] } }) {
  const t = useTranslations("NextStep");
  const [open, setOpen] = useState<NextStepAction | null>(null);
  if (!actions.length) return null;
  const menu = (trigger: React.ReactNode, listed: NextStepAction[], more?: React.ReactNode) => <DropdownMenu>
    <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56" sheetTitle={t("button")}>{more ? <DropdownMenuLabel>{t("button")}</DropdownMenuLabel> : null}<NextStepItems actions={listed} onPick={setOpen} />{more ? <><DropdownMenuSeparator />{more}</> : null}</DropdownMenuContent>
  </DropdownMenu>;
  return <>
    {menu(<Button type="button" variant="outline" className={cn("min-h-11", phone && "max-lg:hidden", className)} data-next-step=""><Plus aria-hidden="true" />{t("button")}</Button>, actions)}
    {phone && <ShellHeaderPortal><div className="ms-auto lg:hidden">{menu(<PhoneRoundButton label={t("button")} data-next-step=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>, phone.actions ?? actions, phone.more)}</div></ShellHeaderPortal>}
    {open && <NextStepForm tenantId={tenantId} action={open} onClose={() => setOpen(null)} />}
  </>;
}

/** Opens one step straight away, when another screen sent the person back here to finish it; closing clears the address. */
export function OpenStep({ tenantId, action, after }: { tenantId: string; action: NextStepAction; after: string }) {
  const router = useRouter(), [open, setOpen] = useState(true);
  return open ? <NextStepForm tenantId={tenantId} action={action} onClose={() => { setOpen(false); router.replace(after, { scroll: false }); }} /> : null;
}
