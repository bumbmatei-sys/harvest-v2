import Link from "next/link";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { GuestListDrawing } from "@/components/illustration/guest-list-drawing";
import { StatusBadge } from "@/components/status-badge";
import UserAvatar from "@/components/user-avatar";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Button } from "@/components/ui/button";
import { defineStatusTones } from "@/lib/status-tone";
import type { EventState } from "@/lib/event-view";

const tone = defineStatusTones({ going: "success", maybe: "neutral", not_going: "neutral", waitlisted: "warning" });
export type RosterEntry = { userId: string; name: string; state: EventState; eligible: boolean };

/** Responses to one event: name, response and whether the seat is still valid (a member who left or lost access shows as lapsed). Cards on phones. */
export function RosterTable({ entries, next, share }: { entries: RosterEntry[]; next: string | null; /** Offered while nobody has answered. */ share?: ReactNode }) {
  const t = useTranslations("Events");
  const columns: DataTableColumn[] = [
    { id: "name", header: t("rosterName"), card: "title" }, { id: "state", header: t("rosterResponse") }, { id: "seat", header: t("rosterSeat") },
  ];
  const rows: DataTableRow[] = entries.map((entry) => ({ id: entry.userId, label: entry.name || t("unnamed"), cells: {
    name: <span className="font-medium">{entry.name || t("unnamed")}</span>,
    state: <StatusBadge tone={tone(entry.state)} label={t(`rsvp.${entry.state}`)} />,
    // Someone who is not coming holds no seat to speak of.
    seat: entry.state === "not_going" ? "" : t(entry.eligible ? "seatActive" : "seatLapsed"),
  } }));
  // Nobody yet: no table and no box around the words.
  if (!entries.length && !next) return <EmptyState drawing={<GuestListDrawing />} title={t("rosterEmpty")} action={share} />;
  return <div className="space-y-4">
    {/* A phone shows one row per person, as under Check-in; a computer the table. */}
    <ItemGroup aria-label={t("rosterTitle")} className="gap-0 rounded-xl border bg-card px-4 shadow-soft has-data-[size=sm]:gap-0 lg:hidden" data-roster-list="">
      {entries.map((entry) => <Item key={entry.userId} role="listitem" size="sm" className="rounded-none border-x-0 border-t-0 border-b-border px-0 last:border-b-0">
        {/* A guest with no name gets the person drawing, not the initials of "No name". */}
        <ItemMedia><UserAvatar name={entry.name} /></ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="block w-full truncate">{entry.name || t("unnamed")}</ItemTitle>
          {!entry.eligible && entry.state !== "not_going" && <ItemDescription className="text-xs">{t("seatLapsed")}</ItemDescription>}
        </ItemContent>
        <ItemActions><StatusBadge tone={tone(entry.state)} label={t(`rsvp.${entry.state}`)} className="rounded-full" /></ItemActions>
      </Item>)}
    </ItemGroup>
    <div className="max-lg:hidden"><DataTable label={t("rosterTitle")} columns={columns} rows={rows} empty={<EmptyState title={t("rosterEmpty")} />} /></div>
    {next && <Button asChild variant="outline" className="min-h-11"><Link href={next} prefetch={false}>{t("rosterNext")}</Link></Button>}
  </div>;
}
