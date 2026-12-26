"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ScanQrCode, Search, UserCheck } from "lucide-react";
import { defineStatusTones } from "@/lib/status-tone";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import UserAvatar from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Indicator, IndicatorBadge } from "@/components/ui/indicator";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ConflictDialog } from "./conflict-dialog";
import { OfflineBar } from "./offline-bar";
import { OfflineEmpty } from "./offline-empty";
import { ScanDialog } from "./scan-dialog";
import { useCheckIn } from "./use-check-in";
import { WaitingList } from "./waiting-list";

const badgeTone = defineStatusTones({ waiting: "warning", sent: "success", conflict: "info", rejected: "danger" });

/**
 * Roster check-in (prototype Attendees tab): "X of Y checked in", search, one row per person with Check in / Checked in (tap again to undo),
 * and Scan pass. Works offline for the people already on screen; their actions wait on the device until the connection is back.
 */
export function CheckInView({ tenantId, eventId, userId }: { tenantId: string; eventId: string; userId: string }) {
  const t = useTranslations("CheckIn"), events = useTranslations("Events");
  const state = useCheckIn({ tenantId, eventId, userId });
  const [scan, setScan] = useState(false), [showWaiting, setShowWaiting] = useState(false);
  const [later, setLater] = useState<string | null>(null);
  const conflictId = state.conflict?.entry.clientActionId ?? null;

  return <div className="min-w-0 space-y-4" data-checkin-view="">
    <OfflineBar online={state.online} waiting={state.waiting} open={showWaiting} onToggle={() => setShowWaiting((value) => !value)} onSend={() => void state.retry()} />
    {showWaiting && <WaitingList entries={state.entries} onRetry={(entry) => void state.retry(entry)} onDiscard={(entry) => void state.discard(entry)} onChoose={(entry) => { state.choose(entry.clientActionId); setLater(null); }} />}

    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground" aria-live="polite" data-checkin-counts="">{state.counts ? t("counts", state.counts) : " "}</p>
      </div>
      <Indicator>
        <Button type="button" className="min-h-11 rounded-full lg:min-h-9" aria-label={state.waiting > 0 ? t("scanWaiting", { count: state.waiting }) : undefined} onClick={() => setScan(true)}>
          <ScanQrCode aria-hidden="true" />{t("scan")}
        </Button>
        <IndicatorBadge count={state.waiting} tone="warning" aria-hidden="true" data-testid="waiting-indicator" />
      </Indicator>
    </div>

    <form role="search" onSubmit={(event) => event.preventDefault()}>
      <InputGroup className="h-11 border-transparent bg-muted shadow-search lg:h-9">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" aria-label={t("search")} placeholder={t("search")} value={state.query} maxLength={100} onChange={(event) => state.setQuery(event.target.value)} />
      </InputGroup>
    </form>

    {state.load === "loading" && <div className="space-y-3" aria-busy="true"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>}
    {state.load === "offline" && state.rows.length === 0 && <OfflineEmpty onRetry={state.reload} />}
    {state.load === "error" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("errors.load")}
      <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={state.reload}>{t("tryAgain")}</Button></AlertDescription></Alert>}
    {state.load === "ready" && state.rows.length === 0 && <EmptyState illustration={state.query.trim() ? undefined : "emptyCheckIn"} icon={UserCheck} title={t(state.query.trim() ? "noMatch" : "empty")} />}

    {state.rows.length > 0 && <ItemGroup aria-label={t("title")} className="gap-0 rounded-xl border bg-card px-4 shadow-soft has-data-[size=sm]:gap-0">
      {state.rows.map(({ record, checkedIn, badge, busy, error }) => {
        const name = record.name || t("unnamed");
        // At the door only someone who is going is checked in; anyone else is shown with their answer, as under Responses.
        const coming = record.rsvp === "going" && record.eligible !== false;
        return <Item key={record.userId} role="listitem" size="sm" className="rounded-none border-x-0 border-t-0 border-b-border px-0 last:border-b-0" data-person={record.userId}>
          <ItemMedia><UserAvatar name={record.name} /></ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="block w-full truncate">{name}</ItemTitle>
            {!coming && !checkedIn && <ItemDescription className="text-xs">{record.eligible !== false ? events(`rsvp.${record.rsvp}`) : events("seatLapsed")}</ItemDescription>}
            {(badge || error) && <ItemDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {badge && <StatusBadge tone={badgeTone(badge)} label={t(`badge.${badge}`)} />}
              {error && <span className="text-destructive">{t(`errors.${error}`)}</span>}
            </ItemDescription>}
          </ItemContent>
          <ItemActions>
            {!coming && !checkedIn ? record.eligible !== false && state.open && <Button type="button" variant="outline" className="min-h-11 min-w-28 rounded-full lg:min-h-9" disabled={!state.online} aria-disabled={busy || undefined}
              aria-label={t("markGoingName", { name })} onClick={() => { if (!busy) void state.markGoing(record); }}>{busy ? <Spinner decorative size="sm" /> : null}{t("markGoing")}</Button>
            : <Button type="button" variant={checkedIn ? "secondary" : "default"} className="min-h-11 min-w-28 rounded-full lg:min-h-9" aria-pressed={checkedIn}
              aria-label={checkedIn ? t("undoName", { name }) : t("checkInName", { name })} aria-disabled={busy || undefined}
              onClick={() => { if (!busy) void state.act({ record }, checkedIn ? "undo" : "check_in"); }}>
              {busy ? <Spinner decorative size="sm" /> : checkedIn ? <Check aria-hidden="true" /> : null}{t(checkedIn ? "checkedIn" : "checkIn")}
            </Button>}
          </ItemActions>
        </Item>;
      })}
    </ItemGroup>}
    {state.cursor && state.online && state.load === "ready" && <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={state.loadMore}>{t("loadMore")}</Button>}

    <ScanDialog open={scan} onOpenChange={setScan} onCode={(code) => state.act({ passToken: code }, "check_in")} />
    <ConflictDialog key={conflictId ?? "none"} conflict={state.conflict} open={Boolean(state.conflict) && later !== conflictId} onLater={() => setLater(conflictId)} onResolve={state.resolve} />
  </div>;
}
