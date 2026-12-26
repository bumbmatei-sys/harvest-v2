/** Derived from Shadcn UI Kit item chat-ui1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import {
  ArrowLeftIcon,
  CheckCheckIcon,
  FolderPlusIcon,
  ListPlusIcon,
  MailIcon,
  MailOpenIcon,
  MoreHorizontalIcon,
  RotateCwIcon,
  StarIcon,
  TagIcon,
  UserRoundIcon,
  UserRoundPlusIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SocialPlatform } from "@/lib/social/platforms";

export type ThreadMarkers = { read: boolean; starred: boolean; done: boolean; assigneeId: string | null };

/**
 * The full-screen thread's top bar on phones, as the founder's prototype (harvest-mobile publish.js, conversation view): the round back button on the
 * left, the person's name small in the middle, and one More menu on the right with the desktop's read, done, star and assign actions (it shows the
 * current state). "Network · account · kind" and the markers are for screen readers only.
 */
export function PhoneThreadHeader({ title, meta, markers, me, assignees, busy, assignedLabel, onBack, sub, onRead, onStar, onDone, onAssign, linked = false, onLinkPerson, inProject = false, onLinkProject, onAddTask, onLabels }: {
  title: string; meta: string; platform?: SocialPlatform | null; markers: ThreadMarkers | null; me: string; assignees: readonly { id: string; name: string }[]; busy: boolean;
  assignedLabel?: string; onBack: () => void; /** A quiet line under the name (the network). */ sub?: string; onRead?: () => void; onStar?: () => void; onDone?: () => void; onAssign?: (id: string | null) => void;
  /** Offered only to people who may link a person or write tasks. */ linked?: boolean; onLinkPerson?: () => void; inProject?: boolean; onLinkProject?: () => void; onAddTask?: () => void; onLabels?: () => void;
}) {
  const t = useTranslations("SocialInbox");
  return (
    <div className="grid shrink-0 grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 px-4 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2" data-testid="phone-thread-header">
      <PhoneRoundButton label={t("thread.back")} onClick={onBack}><ArrowLeftIcon aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
      <div className="min-w-0 text-center"><h2 className="truncate text-[15px] font-semibold" data-testid="thread-title">{title}</h2>
        {sub && <span aria-hidden="true" className="block truncate text-[13px] text-muted-foreground">{sub}</span>}</div>
      <p className="sr-only" data-testid="thread-meta">{[meta, markers?.done ? t("row.done") : null, markers?.assigneeId ? assignedLabel : null].filter(Boolean).join(" · ")}</p>
      {markers && <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <PhoneRoundButton label={t("actions.label")} disabled={busy} data-testid="thread-actions"><MoreHorizontalIcon aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60" sheetTitle={title}>
          <DropdownMenuItem className="min-h-11" onSelect={onRead}>
            {markers.read ? <MailIcon /> : <MailOpenIcon />}
            {markers.read ? t("actions.markUnread") : t("actions.markRead")}
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" onSelect={onDone}>
            {markers.done ? <RotateCwIcon /> : <CheckCheckIcon />}
            {markers.done ? t("actions.reopen") : t("actions.done")}
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" onSelect={onStar}>
            <StarIcon className={markers.starred ? "fill-current" : undefined} />
            {markers.starred ? t("actions.unstar") : t("actions.star")}
          </DropdownMenuItem>
          {onLinkPerson && <DropdownMenuItem className="min-h-11" onSelect={onLinkPerson}><UserRoundPlusIcon />{linked ? t("actions.linkedPerson") : t("actions.linkPerson")}</DropdownMenuItem>}
          {onLinkProject && <DropdownMenuItem className="min-h-11" onSelect={onLinkProject}><FolderPlusIcon />{inProject ? t("actions.linkedProject") : t("actions.linkProject")}</DropdownMenuItem>}
          {onLabels && <DropdownMenuItem className="min-h-11" onSelect={onLabels}><TagIcon />{t("team.labels")}</DropdownMenuItem>}
          {onAddTask && <DropdownMenuItem className="min-h-11" onSelect={onAddTask}><ListPlusIcon />{t("actions.addTask")}</DropdownMenuItem>}
          {/* No separator: the sheet's rows are already divided. */}
          <DropdownMenuLabel className="flex items-center gap-2"><UserRoundIcon className="size-4" aria-hidden="true" />{t("actions.assign")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={markers.assigneeId ?? ""} onValueChange={(value) => onAssign?.(value || null)}>
            <DropdownMenuRadioItem value="" className="min-h-11" data-testid="assign-none">{t("actions.unassigned")}</DropdownMenuRadioItem>
            {assignees.map((person) => (
              <DropdownMenuRadioItem key={person.id} value={person.id} className="min-h-11" data-testid="assign-option">
                {person.id === me ? t("actions.you", { name: person.name }) : person.name}
              </DropdownMenuRadioItem>
            ))}
            {markers.assigneeId && !assignees.some((person) => person.id === markers.assigneeId) && <DropdownMenuRadioItem value={markers.assigneeId} className="min-h-11">{t("row.assigned")}</DropdownMenuRadioItem>}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>}
    </div>
  );
}
