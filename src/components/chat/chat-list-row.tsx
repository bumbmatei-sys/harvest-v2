/** Derived from bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/(auth)/chats/components/chat-list-item.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EarlyTap } from "@/components/early-tap";

/**
 * One conversation row of a chat list: a real button holding the avatar, the name with its time, and a second line (preview or status) with trailing
 * markers, plus an optional menu beside it. Shared by community private messages (DmList) and the social inbox on phones.
 */
export function ChatListRow({
  active,
  onSelect,
  avatar,
  name,
  time,
  preview,
  trailing,
  end,
  flush = false,
  menu,
  className,
  buttonClassName,
  nameClassName,
  buttonProps,
  earlyTap = false,
}: {
  active: boolean | null;
  onSelect: () => void;
  avatar: ReactNode;
  name: ReactNode;
  time?: ReactNode;
  preview?: ReactNode;
  trailing?: ReactNode;
  /** A chevron, check or badge at the end of the row, centred on its height. */
  end?: ReactNode;
  /** The founder's flat tool-screen row (`.lines .line`): 65px, no side padding, 14px name. */
  flush?: boolean;
  menu?: ReactNode;
  className?: string;
  buttonClassName?: string;
  nameClassName?: string;
  buttonProps?: Record<`data-${string}`, string | boolean | undefined>;
  /** For a row that is drawn with the page: a tap made before the app is ready is played once when it is. */
  earlyTap?: boolean;
}) {
  const button = (
      <Button
        variant="ghost"
        onClick={onSelect}
        aria-current={active ? "page" : undefined}
        className={cn("h-auto min-h-16 min-w-0 flex-1 items-center justify-start gap-4 whitespace-normal rounded-none py-4 px-6 text-left font-normal hover:bg-transparent", flush && "min-h-[65px] gap-3 px-0 py-2", buttonClassName)}
        {...buttonProps}
      >
        {avatar}
        <span className="grow min-w-0">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn("font-medium truncate", flush && "text-sm", nameClassName)}>{name}</span>
            {time}
          </span>
          <span className="flex items-center gap-1.5 mt-0.5">
            {preview}
            {trailing}
          </span>
        </span>
        {end && <span className="flex shrink-0 items-center self-center">{end}</span>}
      </Button>
  );
  return (
    <li
      className={cn(
        "flex items-center gap-1 pe-2 hover:bg-muted group min-w-0 relative",
        { "bg-muted": active },
        className
      )}
    >
      {earlyTap ? <EarlyTap>{button}</EarlyTap> : button}
      {menu}
    </li>
  );
}
