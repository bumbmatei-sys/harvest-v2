/** Derived from Shadcn UI Kit item chat-ui1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import {
  ArrowLeftIcon,
  CheckCheckIcon,
  MailIcon,
  MailOpenIcon,
  MoreHorizontalIcon,
  RotateCwIcon,
  StarIcon,
  UserRoundIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
} from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/status-badge";
import { PlatformLogo } from "@/components/social/platform-logo";
import type { SocialPlatform } from "@/lib/social/platforms";

const initials = (name: string) =>
  name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export type ThreadMarkers = { read: boolean; starred: boolean; done: boolean; assigneeId: string | null };

/**
 * The full-screen thread's header on phones (prototype conversation): back, the person's initials with the platform badge, the name and
 * "platform · account · kind", the Done and assigned markers, and a More menu with the desktop's read, star, done and assign actions.
 */
export function PhoneThreadHeader({ title, meta, platform, markers, me, assignees, busy, assignedLabel, onBack, onRead, onStar, onDone, onAssign }: {
  title: string; meta: string; platform: SocialPlatform | null; markers: ThreadMarkers | null; me: string; assignees: readonly { id: string; name: string }[]; busy: boolean;
  assignedLabel?: string; onBack: () => void; onRead?: () => void; onStar?: () => void; onDone?: () => void; onAssign?: (id: string | null) => void;
}) {
  const t = useTranslations("SocialInbox");
  return (
    <header className="flex min-h-14 shrink-0 items-center gap-2 border-b px-2.5 pt-[env(safe-area-inset-top)]" data-testid="phone-thread-header">
      <button
        type="button"
        className="group inline-flex size-11 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        aria-label={t("thread.back")}
        onClick={onBack}
        data-testid="thread-back"
      >
        <span className="inline-flex size-9 items-center justify-center rounded-full border bg-background transition-colors group-hover:bg-muted dark:bg-input/30 [&_svg]:size-4"><ArrowLeftIcon aria-hidden="true" /></span>
      </button>
      {platform && <Avatar className="overflow-visible" aria-hidden="true">
        <AvatarFallback className="text-[10px]">{initials(title)}</AvatarFallback>
        <AvatarBadge className="-right-1 -bottom-1 bg-background ring-background group-data-[size=default]/avatar:size-4 group-data-[size=default]/avatar:[&>svg]:size-3"><PlatformLogo platform={platform} colored className="size-3" /></AvatarBadge>
      </Avatar>}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[13px] font-semibold" tabIndex={-1} data-testid="thread-title">{title}</h2>
        <p className="text-muted-foreground truncate text-[11px]">{meta}</p>
      </div>
      {markers && <div className="flex shrink-0 items-center gap-1">
        {markers.done && <StatusBadge tone="success" label={t("row.done")} />}
        {markers.assigneeId && assignedLabel && <StatusBadge tone="info" dot label={assignedLabel} />}
      </div>}
      {markers && <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-responsive"
            aria-label={t("actions.label")}
            disabled={busy}
            data-testid="thread-actions"
          >
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuItem className="min-h-11" onSelect={onRead}>
            {markers.read ? <MailIcon /> : <MailOpenIcon />}
            {markers.read ? t("actions.markUnread") : t("actions.markRead")}
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" onSelect={onStar}>
            <StarIcon className={markers.starred ? "fill-current" : undefined} />
            {markers.starred ? t("actions.unstar") : t("actions.star")}
          </DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" onSelect={onDone}>
            {markers.done ? <RotateCwIcon /> : <CheckCheckIcon />}
            {markers.done ? t("actions.reopen") : t("actions.done")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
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
    </header>
  );
}
