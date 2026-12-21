/** Harvest-owned unified phone row list for ministry Events: composes existing shadcn Item, Harvest AppTile, and StatusBadge without new kit code. Local notes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CalendarCheck, ChevronRight } from "lucide-react";

import { AppTile } from "@/components/phone-nav/app-dock";
import { StatusBadge } from "@/components/status-badge";
import { phaseTone } from "@/components/events/event-card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item";
import { eventPhase, formatDay, formatTime, type EventItem } from "@/lib/event-view";
import { joinParts } from "@/lib/social/join";
import { cn } from "@/lib/utils";

/**
 * Unified phone list rows for ministry Events (R4): coloured Events app tile,
 * title, date/time (and optional location) metadata, status badge when relevant,
 * and chevron linking to the existing event detail screen.
 */
export function EventsPhoneRows({
  events,
  detail,
  now,
  label,
}: {
  events: readonly EventItem[];
  detail: string;
  now: number;
  label: string;
}) {
  const t = useTranslations("Events");
  const locale = useLocale();

  return (
    <ul
      data-phone-rows=""
      data-events-phone-rows=""
      aria-label={label}
      className="divide-y divide-[var(--hv-row-line)]"
    >
      {events.map((event) => {
        const phase = eventPhase(event, now);
        const open = phase === "upcoming" || phase === "live";
        const cancelled = event.status === "cancelled";
        const meta = joinParts([
          formatDay(event.startsAt, event.timeZone, locale),
          formatTime(event.startsAt, event.timeZone, locale),
          event.location || undefined,
        ]);

        return (
          <li key={event.id} data-event-row={event.title}>
            <Item
              size="sm"
              variant="outline"
              asChild
              className="min-h-14 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 text-start outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Link href={`${detail}/${event.id}`} prefetch={false}>
                <AppTile
                  app={{ icon: CalendarCheck, tone: "gold" }}
                  className="size-10 rounded-xl [&>svg]:size-[18px]"
                />
                <ItemContent className="min-w-0 flex-1 gap-0.5">
                  <ItemTitle
                    className={cn(
                      "block w-full truncate text-[15px] font-semibold",
                      cancelled && "line-through",
                    )}
                  >
                    {event.title}
                  </ItemTitle>
                  <ItemDescription className="truncate text-xs">
                    {meta}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="shrink-0 gap-2">
                  {phase !== "upcoming" && (
                    <StatusBadge
                      tone={phaseTone(phase)}
                      label={t(`phases.${phase}`)}
                      dot
                    />
                  )}
                  {open && event.capacity !== null && event.available === 0 && (
                    <StatusBadge tone="warning" label={t("full")} />
                  )}
                  <ChevronRight
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </ItemActions>
              </Link>
            </Item>
          </li>
        );
      })}
    </ul>
  );
}
