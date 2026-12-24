/** Derived from Shadcn UI Kit item list-block18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 and for this list 2026-12-09 (check-ins waiting to send). Kit row layout with Retry and Discard at the row end; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { QrCode, RotateCw, Scale, X } from "lucide-react";

import { memberInitials } from "@/lib/community-members";
import type { QueuedAction } from "@/lib/event-checkin/queue";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";

const tone = { waiting: "warning", conflict: "info", rejected: "danger" } as const;

/** The actions stored on this device for this event, oldest first: Retry sends now, Discard drops the action, Choose opens the version choice. */
export function WaitingList({ entries, onRetry, onDiscard, onChoose }: { entries: readonly QueuedAction[]; onRetry: (entry: QueuedAction) => void; onDiscard: (entry: QueuedAction) => void; onChoose: (entry: QueuedAction) => void }) {
  const t = useTranslations("CheckIn"), moment = useMoment();
  if (entries.length === 0) return null;
  return <section id="checkin-waiting" aria-labelledby="checkin-waiting-title" className="space-y-2" data-waiting-list="">
    <h2 id="checkin-waiting-title" className="text-sm font-semibold">{t("waitingTitle")}</h2>
    <ItemGroup className="gap-0 rounded-xl border px-4 shadow-soft has-data-[size=sm]:gap-0">
      {entries.map((entry) => {
        const name = entry.name || t("scannedPass"), badge = entry.state === "waiting" ? "waiting" : entry.state === "conflict" ? "conflict" : "rejected";
        return <Item key={entry.clientActionId} role="listitem" size="sm" className="rounded-none border-x-0 border-t-0 border-b-border px-0 last:border-b-0" data-waiting={entry.clientActionId}>
          <ItemMedia>
            <Avatar className="border"><AvatarFallback className="uppercase">{entry.name ? memberInitials(entry.name) : <QrCode aria-hidden="true" className="size-4" />}</AvatarFallback></Avatar>
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="max-w-full truncate">{name}</ItemTitle>
            <ItemDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <StatusBadge tone={tone[badge]} label={t(`badge.${badge}`)} />
              <span className="whitespace-nowrap">{t("actionAt", { action: t(`action.${entry.action}`), time: moment(new Date(entry.occurredAt), { hour: "numeric", minute: "2-digit" }) })}</span>
              {entry.error && <span className="text-destructive">{t(`errors.${entry.error}`)}</span>}
            </ItemDescription>
          </ItemContent>
          <ItemActions className="gap-1">
            {entry.state === "conflict"
              ? <Button type="button" variant="ghost" size="icon-sm" className="max-lg:size-11" aria-label={t("chooseName", { name })} onClick={() => onChoose(entry)}><Scale aria-hidden="true" /></Button>
              : (entry.state === "waiting" || entry.error === "refused") && <Button type="button" variant="ghost" size="icon-sm" className="max-lg:size-11" aria-label={t("retryName", { name })} onClick={() => onRetry(entry)}><RotateCw aria-hidden="true" /></Button>}
            <Button type="button" variant="ghost" size="icon-sm" className="max-lg:size-11" aria-label={t("discardName", { name })} onClick={() => onDiscard(entry)}><X aria-hidden="true" /></Button>
          </ItemActions>
        </Item>;
      })}
    </ItemGroup>
  </section>;
}
