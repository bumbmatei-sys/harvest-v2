/** Derived from Shadcn UI Kit item tables7 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the review table layout (person, details, a status badge, Approve and Reject at the row end) drawn on Harvest's shared DataTable. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { ArrowLeftRight, Check, X } from "lucide-react";
import { dayDate, type RosterRequest } from "@/lib/volunteer-roster-ui";
import { useMediaQuery } from "@/hooks/use-media-query";
import { ChipRow } from "@/components/discover/discover-chips";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { PersonRow } from "./people";
import type { RosterContext } from "./volunteers-screen";

/**
 * Staff review swap and can't-serve requests. A swap can be approved only after the replacement accepted (the roster API refuses it before), so the
 * row says who it is waiting for and Approve stays off until then.
 */
export function RequestsView({ context }: { context: RosterContext }) {
  const t = useTranslations("Volunteers"), format = useFormatter();
  const { roster, names, timeZone, act } = context;
  const [filter, setFilter] = useState<"pending" | "all">("pending");
  // Phones: the review cards (tables7 rows as cards, Approve and Reject in each card's footer) and the filter as chips.
  const phone = useMediaQuery("(max-width: 1023.98px)");
  const person = (userId: string | null) => userId ? names.users[userId] ?? null : null;
  // Pending means still answerable: the shift is to come and not called off, as the number on the tab counts.
  const [opened] = useState(() => Date.now());
  const open = (request: RosterRequest) => roster.slots.some((slot) => slot.id === request.slotId && !slot.cancelledAt && Date.parse(slot.startsAt) > opened);
  const list = [...roster.requests].filter((request) => filter === "all" || (request.state === "pending" && open(request))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const waiting = (request: RosterRequest) => request.kind === "swap" && !request.replacementAcceptedAt;

  const columns: DataTableColumn[] = [
    { id: "person", header: t("requests.columns.person"), card: "title" },
    { id: "shift", header: t("requests.columns.shift"), className: "w-full max-w-0" },
    { id: "kind", header: t("requests.columns.kind") },
    { id: "state", header: t("requests.columns.state") },
    { id: "actions", header: t("requests.columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const rows: DataTableRow[] = list.map((request) => {
    const slot = roster.slots.find((item) => item.id === request.slotId), replacement = person(request.replacementUserId) ?? t("volunteer");
    const name = person(request.userId);
    return {
      id: request.id, label: name ?? t("volunteer"),
      cells: {
        person: <div data-request-row={name ?? request.id}><PersonRow name={name} you={request.userId === context.me} /></div>,
        shift: slot ? <div className="flex min-w-0 flex-col"><span className="truncate font-medium">{slot.title}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">{t("requests.when", { day: format.dateTime(printableDay(dayDate(slot.serviceDate)), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }), time: format.dateTime(new Date(slot.startsAt), { hour: "numeric", minute: "2-digit", timeZone }) })}</span></div>
          : <span className="text-muted-foreground">{t("noRole")}</span>,
        kind: <div className="flex flex-col gap-0.5"><span className="whitespace-nowrap">{t(`requests.kinds.${request.kind}`)}</span>
          {request.kind === "swap" && <span className="whitespace-nowrap text-xs text-muted-foreground">{request.replacementAcceptedAt ? t("requests.accepted", { name: replacement }) : t("requests.awaiting", { name: replacement })}</span>}</div>,
        state: <Badge variant={request.state === "pending" ? "outline" : "secondary"}>{t(`requests.states.${request.state}`)}</Badge>,
        actions: request.state === "pending" ? <div className="flex justify-end gap-1.5 max-md:justify-start">
          <Button size="sm" variant="outline" className="max-lg:min-h-11" onClick={() => void act({ action: "reject", requestId: request.id })}><X aria-hidden="true" />{t("requests.reject")}</Button>
          <Button size="sm" className="max-lg:min-h-11" disabled={waiting(request)} onClick={() => void act({ action: "approve", requestId: request.id })}><Check aria-hidden="true" />{t("requests.approve")}</Button>
        </div> : null,
      },
    };
  });

  // On a phone the wrapper keeps the chip row's touch-area margins inside it, so the cards start 16px below the chips.
  return <div className="space-y-3 max-lg:space-y-4" data-requests="">
    {phone ? <div className="flex flex-col"><ChipRow label={t("requests.tabsLabel")} labelHidden className="mx-0 px-0" chips={(["pending", "all"] as const).map((value) => ({ id: value, label: t(`requests.tabs.${value}`), active: filter === value, onSelect: () => setFilter(value) }))} /></div>
    : <ToggleGroup type="single" variant="outline" size="sm" value={filter} onValueChange={(value) => value && setFilter(value as "pending" | "all")} aria-label={t("requests.tabsLabel")}>
      <ToggleGroupItem value="pending" className="max-lg:min-h-11">{t("requests.tabs.pending")}</ToggleGroupItem>
      <ToggleGroupItem value="all" className="max-lg:min-h-11">{t("requests.tabs.all")}</ToggleGroupItem>
    </ToggleGroup>}
    {/* Nothing to review: the words alone, with no card around them. */}
    {rows.length ? <DataTable label={t("requests.listLabel")} columns={columns} rows={rows} layout={phone ? "cards" : "auto"} empty={null} />
      : <EmptyState icon={ArrowLeftRight} title={filter === "pending" ? t("requests.emptyPending") : t("requests.empty")} size="compact" className="border-0" />}
  </div>;
}
