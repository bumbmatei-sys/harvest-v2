/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/(auth)/chats/components/chat-header.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";

import type { Ref } from "react";
import { ArrowLeft, Hash, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import UserAvatar from "@/components/user-avatar";
import { Button } from "@/components/ui/button";
import type { ChatChannel } from "@/lib/chat-view";

/** Channel header: back (phone), channel list toggle (tablet), mark, name that opens the channel info, and actions. */
export function ChatHeader({ channel, person, subtitle, phoneSubtitle, onBack, backHidden = "md:hidden", backLabel, listToggle, onInfo, headingRef, nameRef, children }: {
  /** A channel, or (private messages) the other person's name with initials in place of a channel mark. */
  channel?: ChatChannel;
  person?: string;
  backLabel?: string;
  subtitle?: string;
  /** Phones (founder mockup): the one-line subtitle under the name, instead of `subtitle`. */
  phoneSubtitle?: string;
  onBack: () => void;
  /** Where the back button stops showing (the width from which the list sits beside the conversation). */
  backHidden?: string;
  listToggle: React.ReactNode;
  onInfo: () => void;
  headingRef: Ref<HTMLHeadingElement>;
  nameRef: Ref<HTMLButtonElement>;
  children: React.ReactNode;
}) {
  const t = useTranslations("CommunityChat");
  const title = channel?.name ?? person ?? "";
  const Icon = channel?.accessMode === "all" ? Hash : Lock;
  return <div data-cp-roomhead="" className="flex min-h-16 shrink-0 items-center justify-between gap-2 border-b px-3 sm:px-4">
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <Button variant="outline" size="icon" className={`size-11 shrink-0 ${backHidden}`} onClick={onBack} aria-label={backLabel ?? t("backToChannels")}><ArrowLeft aria-hidden="true" /></Button>
      {listToggle}
      {person !== undefined ? <UserAvatar name={title} className="size-10" />
        : channel?.emoji ? <UserAvatar name={title} emoji={channel.emoji} className="size-10" />
        : <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"><Icon className="size-4" aria-hidden="true" /></span>}
      <div className="flex min-w-0 flex-1 flex-col">
        <h2 ref={headingRef} tabIndex={-1} className="min-w-0 truncate leading-tight font-semibold outline-none">
          <Button ref={nameRef} variant="ghost" className="-ms-2 h-auto min-h-11 max-w-full justify-start px-2 font-semibold" aria-haspopup="dialog" onClick={onInfo}>
            <span className="truncate">{title}</span></Button></h2>
        {subtitle && <span className={`-mt-2 truncate text-xs text-muted-foreground${phoneSubtitle ? " max-lg:hidden" : ""}`}>{subtitle}</span>}
        {phoneSubtitle && <span className="-mt-2 truncate text-xs text-muted-foreground lg:hidden" data-cp-subtitle="">{phoneSubtitle}</span>}
      </div>
    </div>
    <div className="flex shrink-0 items-center gap-1">{children}</div>
  </div>;
}
