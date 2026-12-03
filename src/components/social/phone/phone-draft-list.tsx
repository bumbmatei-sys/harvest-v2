/** Derived from Shadcn UI Kit item social-media-post3 (premium), registry retrieved 2026-12-03, approved 2026-11-27, again 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { CalendarPlusIcon, CopyIcon, EditIcon, FileTextIcon, MoreHorizontalIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { PlatformLogo } from "@/components/social/platform-logo";
import type { ConnectionView, DraftSummary } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";

/**
 * "Pick up a draft" cards (Eden 28): date and time, the Draft chip, two lines of text and the platform glyphs. Tapping the text opens the composer;
 * the More menu keeps the desktop's Open, Schedule and Duplicate.
 */
export function PhoneDraftList({ tenantId, drafts, connections, onSchedule, onDuplicate, busyId }: {
  tenantId: string; drafts: readonly DraftSummary[]; connections: readonly ConnectionView[];
  onSchedule: (draft: DraftSummary) => void; onDuplicate: (draft: DraftSummary) => void; busyId?: string | null;
}) {
  const t = useTranslations("SocialPublish.drafts"), phone = useTranslations("SocialPhone.queue"), locale = useLocale();
  if (drafts.length === 0) return <EmptyState icon={FileTextIcon} title={t("empty")} size="compact" />;
  const platformsOf = (draft: DraftSummary) => draft.connectionIds.flatMap((id) => { const connection = connections.find((item) => item.id === id); return connection ? [connection.platform] : []; });
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="drafts-list">
      {drafts.map((draft) => {
        const href = `/workspaces/${tenantId}/social/compose?draft=${draft.id}`;
        const when = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(draft.updatedAt));
        const platforms = platformsOf(draft);
        return (
          <li key={draft.id} data-testid="draft-item">
            <Card className="w-full gap-3 rounded-2xl py-3.5 shadow-none">
              <CardHeader className="flex flex-row items-center justify-between gap-3 px-3.5">
                <p className="text-muted-foreground text-xs font-medium tabular-nums">{when}</p>
                <div className="flex items-center gap-1">
                  <StatusBadge tone="neutral" label={phone("draft")} />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-responsive" className="-mr-2" disabled={busyId === draft.id}>
                        <MoreHorizontalIcon />
                        <span className="sr-only">{phone("moreFor", { when })}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem asChild className="min-h-11">
                        <Link href={href} prefetch={false}><EditIcon /><span>{t("open")}</span></Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" onSelect={() => onSchedule(draft)}>
                        <CalendarPlusIcon />
                        <span>{t("schedule")}</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11" onSelect={() => onDuplicate(draft)}>
                        <CopyIcon />
                        <span>{t("duplicate")}</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 px-3.5">
                <Link href={href} prefetch={false} className="block min-h-11 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-testid="draft-open">
                  <p className="line-clamp-2 text-[15px] leading-relaxed break-words">{draft.summary || t("untitled")}</p>
                </Link>
                <div className="text-muted-foreground flex items-center gap-2.5">
                  {platforms.length === 0 ? <span className="text-xs">{t("noAccounts")}</span> : platforms.map((platform, index) => (
                    <span key={`${platform}-${index}`} className="inline-flex"><PlatformLogo platform={platform} className="size-4" /><span className="sr-only">{platformLabels[platform]}</span></span>
                  ))}
                </div>
              </CardContent>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
