/** Derived from Shadcn UI Kit item social-media-post2 (premium), registry retrieved 2026-12-03, approved 2026-11-27, again 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { MoreVerticalIcon, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type CardAction = { key: string; label: string; icon: LucideIcon; onSelect: () => void; disabled?: boolean; destructive?: boolean };

/**
 * One queue, sent or attention post on phones (Eden 04, prototype Scheduled): the time line with the status chip and a More menu holding the
 * desktop's card actions, the text (tap to open the post), and the platform glyphs. `children` holds per-destination states and retries.
 */
export function PhonePostCard({ when, badge, text, glyphs, actions, onOpen, openLabel, children, testId, kind }: {
  when: string; badge: React.ReactNode; text: string; glyphs: React.ReactNode; actions: readonly CardAction[]; onOpen?: () => void; openLabel?: string;
  children?: React.ReactNode; testId: string; kind: string;
}) {
  const t = useTranslations("SocialPhone.queue");
  const main = actions.filter((action) => !action.destructive), destructive = actions.filter((action) => action.destructive);
  return (
    <Card className="relative w-full gap-3 overflow-hidden rounded-2xl py-3.5 shadow-none" data-testid={testId} data-queue-kind={kind}>
      <CardHeader className="flex flex-row items-center justify-between gap-3 px-3.5">
        <p className="text-muted-foreground min-w-0 truncate text-xs font-medium tabular-nums">{when}</p>
        <div className="flex shrink-0 items-center gap-1">
          {badge}
          {actions.length > 0 && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-responsive" className="-mr-2" data-testid="post-card-menu">
                <MoreVerticalIcon />
                <span className="sr-only">{t("moreFor", { when })}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {main.map((action) => (
                <DropdownMenuItem key={action.key} disabled={action.disabled} onSelect={action.onSelect} className="min-h-11">
                  <action.icon />
                  <span>{action.label}</span>
                </DropdownMenuItem>
              ))}
              {destructive.length > 0 && main.length > 0 && <DropdownMenuSeparator />}
              {destructive.map((action) => (
                <DropdownMenuItem key={action.key} variant="destructive" disabled={action.disabled} onSelect={action.onSelect} className="min-h-11">
                  <action.icon />
                  <span>{action.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
      </CardHeader>

      <CardContent className="space-y-2 px-3.5">
        {onOpen
          ? <button type="button" onClick={onOpen} aria-label={openLabel} className={cn("block min-h-11 w-full rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}>
              <p className="line-clamp-3 text-[15px] leading-relaxed break-words">{text}</p>
            </button>
          : <p className="line-clamp-3 text-[15px] leading-relaxed break-words">{text}</p>}
        {children}
      </CardContent>

      <CardFooter className="flex items-center justify-between px-3.5">
        <div className="text-muted-foreground flex items-center gap-2.5">{glyphs}</div>
      </CardFooter>
    </Card>
  );
}
