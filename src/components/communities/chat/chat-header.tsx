/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/(auth)/chats/components/chat-header.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";

import type { ReactNode, Ref } from "react";
import { ArrowLeft, Hash, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import UserAvatar from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatChannel } from "@/lib/chat-view";

/**
 * Channel header: back (phone), channel list toggle (tablet), mark, name that opens the channel info, and actions. Also the social inbox's full-screen
 * conversation header on phones: its own avatar (network badge), a plain name (no info pop-up) and the back button up to 1024px.
 */
export function ChatHeader({ channel, person, subtitle, onBack, backLabel, backClassName = "md:hidden", backVariant = "outline", avatar, listToggle, onInfo, headingRef, nameRef, titleTestId, children }: {
  /** A channel, or (private messages) the other person's name with initials in place of a channel mark. */
  channel?: ChatChannel;
  person?: string;
  backLabel?: string;
  subtitle?: string;
  onBack: () => void;
  /** Where the back button hides (default from 768px, where the list sits beside the conversation). */
  backClassName?: string;
  /** "ghost": a plain arrow with no border or fill (the social inbox thread on phones); the tap area stays 44px. */
  backVariant?: "outline" | "ghost";
  /** Replaces the channel mark or initials. */
  avatar?: ReactNode;
  listToggle?: ReactNode;
  /** Without it the name is plain text. */
  onInfo?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  nameRef?: Ref<HTMLButtonElement>;
  titleTestId?: string;
  children: ReactNode;
}) {
  const t = useTranslations("CommunityChat");
  const title = channel?.name ?? person ?? "";
  const Icon = channel?.accessMode === "all" ? Hash : Lock;
  return <div className="flex min-h-16 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4">
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Button variant={backVariant} size="icon" className={cn("size-11 shrink-0", backVariant === "ghost" && "-ms-2 rounded-full", backClassName)} onClick={onBack} aria-label={backLabel ?? t("backToChannels")}><ArrowLeft aria-hidden="true" /></Button>
      {listToggle}
      {avatar !== undefined ? avatar : person !== undefined ? <UserAvatar name={title} className="size-10" />
        : channel?.emoji ? <UserAvatar name={title} emoji={channel.emoji} className="size-10" />
        : <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Icon className="size-4" aria-hidden="true" /></span>}
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 ref={headingRef} tabIndex={-1} className="min-w-0 truncate leading-tight font-semibold outline-none" data-testid={titleTestId}>
          {onInfo ? <Button ref={nameRef} variant="ghost" className="-ms-2 h-auto min-h-11 max-w-full justify-start px-2 font-semibold" aria-haspopup="dialog" onClick={onInfo}>
            <span className="truncate">{title}</span></Button> : title}</h2>
        {subtitle && <span className="-mt-2 truncate text-xs text-muted-foreground">{subtitle}</span>}
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-1">{children}</div>
  </div>;
}
