/** Derived from Shadcn UI Kit item chat-ui1 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import {
  CheckCheckIcon,
  MailIcon,
  MailOpenIcon,
  MoreHorizontalIcon,
  RotateCwIcon,
  StarIcon,
  UserRoundIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Avatar, AvatarBadge, AvatarFallback } from "@/components/ui/avatar";
import { memberInitials } from "@/lib/community-members";
import { ChatHeader } from "@/components/communities/chat/chat-header";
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
import { PlatformLogo } from "@/components/social/platform-logo";
import type { SocialPlatform } from "@/lib/social/platforms";

export type ThreadMarkers = { read: boolean; starred: boolean; done: boolean; assigneeId: string | null };

/**
 * The full-screen thread's header on phones: the community chat header (ChatHeader: a plain ghost back arrow, initials, name) with the network badge on the avatar and one
 * More menu holding the desktop's read, star, done and assign actions (the menu shows the current state). "Platform · account · kind" and the markers
 * are for screen readers only.
 */
export function PhoneThreadHeader({ title, meta, platform, markers, me, assignees, busy, assignedLabel, onBack, onRead, onStar, onDone, onAssign }: {
  title: string; meta: string; platform: SocialPlatform | null; markers: ThreadMarkers | null; me: string; assignees: readonly { id: string; name: string }[]; busy: boolean;
  assignedLabel?: string; onBack: () => void; onRead?: () => void; onStar?: () => void; onDone?: () => void; onAssign?: (id: string | null) => void;
}) {
  const t = useTranslations("SocialInbox");
  return (
    <div className="shrink-0 pt-[env(safe-area-inset-top)]" data-testid="phone-thread-header">
    <ChatHeader
      person={title}
      backLabel={t("thread.back")}
      backClassName="lg:hidden"
      backVariant="ghost"
      onBack={onBack}
      titleTestId="thread-title"
      avatar={<Avatar className="size-10 shrink-0 overflow-visible" aria-hidden="true">
        <AvatarFallback>{memberInitials(title)}</AvatarFallback>
        {platform && <AvatarBadge className="-right-1 -bottom-1 bg-background ring-background group-data-[size=default]/avatar:size-5 group-data-[size=default]/avatar:[&>svg]:size-3.5"><PlatformLogo platform={platform} colored className="size-3.5" /></AvatarBadge>}
      </Avatar>}
    >
      <p className="sr-only" data-testid="thread-meta">{[meta, markers?.done ? t("row.done") : null, markers?.assigneeId ? assignedLabel : null].filter(Boolean).join(" · ")}</p>
      {markers && <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-11 rounded-full"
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
    </ChatHeader>
    </div>
  );
}
