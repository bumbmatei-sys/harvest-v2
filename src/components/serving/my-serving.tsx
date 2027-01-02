/** Harvest-owned composition, no kit code of its own: the shared Card, Item rows with AppTile, Checkbox, Button, DropdownMenu, AlertDialog and Input. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarCheck, Ellipsis, HandHeart, LogOut, UsersRound, X } from "lucide-react";
import { ServingIcon } from "@/lib/phone-icons";
import { useRequest } from "@/hooks/use-request";
import { ServiceOrder } from "@/components/serving/service-order";
import { notify } from "@/lib/toast";
import type { ServingMine, ServingShift } from "@/server/serving";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";

const api = "/api/account/serving/invitations";
type Invitation = ServingMine["invitations"][number];
type Ministry = ServingMine["ministries"][number];

/**
 * A person's own serving: invitations waiting for their answer, and per ministry their teams, coming shifts and away dates. It reads only what is theirs.
 * `ministryId` keeps one ministry (the church page); `invitationsOnly` shows just what waits for an answer (Home and the bell), and nothing when none does.
 * `withOutside` adds, to that, the ministries the person serves without being a member, which their other screens do not list.
 */
export function MyServing({ ministryId, invitationsOnly = false, withOutside = false }: { ministryId?: string; invitationsOnly?: boolean; withOutside?: boolean }) {
  const t = useTranslations("ServingInvites"), screen = useTranslations("MyServing"), request = useRequest();
  const [data, setData] = useState<ServingMine | null>(null), [failed, setFailed] = useState(false), [version, setVersion] = useState(0), [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState<{ id: string; name: string } | null>(null);
  // What a yes could not give: the full shifts, and what on the team still has places.
  const [full, setFull] = useState<{ timeZone: string; full: ServingShift[]; open: ServingShift[] } | null>(null);
  useEffect(() => {
    let current = true;
    void request<ServingMine>(api, { method: "GET" }).then((result) => { if (!current) return; if (result.ok) setData(result.data); setFailed(!result.ok); });
    return () => { current = false; };
  }, [request, version]);

  async function change(method: "POST" | "PUT", body: Record<string, unknown>, done: string) {
    setBusy(true);
    const result = await request<{ full?: ServingShift[]; open?: ServingShift[] }>(api, { method, body });
    const invited = result.ok && result.data.full ? data?.invitations.find((item) => item.id === body.id) : undefined;
    if (result.ok && invited) setFull({ timeZone: invited.timeZone, full: result.data.full!, open: result.data.open ?? [] });
    setBusy(false);
    // The card about the full shifts already says they are on the team.
    if (result.ok) { if (!invited) notify.success(done); } else notify.error(result.error);
    setVersion((current) => current + 1);
    return result.ok;
  }

  // On Home and in the bell a read that fails shows nothing.
  // After accepting: offer the church as the home church, only where the person may choose it (the church page answers) and has not already.
  async function answered(invitation: Invitation, action: string) {
    if (action !== "accept") return;
    const page = await request<{ church: { home: boolean; name: string } }>(`/api/account/churches/${invitation.ministryId}`, { method: "GET" });
    if (page.ok && !page.data.church.home) setOffer({ id: invitation.ministryId, name: page.data.church.name });
  }
  async function makeHome(church: { id: string; name: string }) {
    setBusy(true);
    const result = await request("/api/account/home-church", { method: "PUT", body: { tenantId: church.id } });
    setBusy(false);
    if (result.ok) { notify.success(t("homeChurchSet")); setOffer(null); } else notify.error(result.error);
  }
  const homeOffer = offer && <Card className="gap-3 p-4" data-serving-home-church="">
    <h2 className="text-sm font-semibold">{t("homeChurchAsk", { name: offer.name })}</h2>
    <div className="flex gap-2">
      <Button className="min-h-11 flex-1 lg:min-h-9 lg:flex-none" disabled={busy} onClick={() => void makeHome(offer)}>{t("homeChurchYes")}</Button>
      <Button variant="outline" className="min-h-11 flex-1 lg:min-h-9 lg:flex-none" onClick={() => setOffer(null)}>{t("homeChurchNo")}</Button>
    </div>
  </Card>;

  const fullNote = full && <FullShifts {...full} onClose={() => setFull(null)} />;

  if (failed) return invitationsOnly ? null : <p className="text-sm text-muted-foreground" role="alert">{t("loadFailed")}</p>;
  if (!data) return homeOffer;
  // Stays until closed, above whatever the list shows now.
  const invitations = data.invitations.filter((item) => !ministryId || item.ministryId === ministryId);
  const ministries = data.ministries.filter((item) => (!ministryId || item.ministryId === ministryId) && (!invitationsOnly || (withOutside && !item.member)));
  if (!invitations.length && !ministries.length) return homeOffer || fullNote || invitationsOnly || ministryId ? <>{fullNote}{homeOffer}</> : <EmptyState icon={HandHeart} illustration="emptyServing" title={screen("empty")} />;

  return <div className="space-y-6" data-my-serving="">
    {fullNote}
    {homeOffer}
    {invitations.map((invitation) => <InvitationCard key={invitation.id} invitation={invitation} busy={busy} change={change} answered={answered} />)}
    {ministries.map((ministry) => <MinistryServing key={ministry.ministryId} ministry={ministry} heading={!ministryId} busy={busy} change={change} reload={() => setVersion((current) => current + 1)} />)}
  </div>;
}

type Change = (method: "POST" | "PUT", body: Record<string, unknown>, done: string) => Promise<boolean>;

function useShiftTime() {
  const format = useFormatter();
  // A shift is read on the ministry's own clock.
  return (startsAt: string, endsAt: string, timeZone: string) => `${format.dateTime(new Date(startsAt), { weekday: "short", day: "numeric", month: "short", timeZone })}, ${format.dateTime(new Date(startsAt), { hour: "numeric", minute: "2-digit", timeZone })} – ${format.dateTime(new Date(endsAt), { hour: "numeric", minute: "2-digit", timeZone })}`;
}

function FullShifts({ timeZone, full, open, onClose }: { timeZone: string; full: ServingShift[]; open: ServingShift[]; onClose: () => void }) {
  const t = useTranslations("ServingInvites"), when = useShiftTime();
  const list = (title: string, shifts: ServingShift[]) => <div><h3 className="text-xs text-muted-foreground">{title}</h3>
    <ul className="divide-y text-sm">{shifts.map((shift) => <li key={shift.slotId} className="py-2"><p className="font-medium">{shift.title}</p>
      <p className="text-xs text-muted-foreground tabular-nums">{when(shift.startsAt, shift.endsAt, timeZone)}</p></li>)}</ul></div>;
  return <Card className="gap-3 p-4" data-serving-full="">
    <h2 className="text-sm font-semibold">{t("fullTitle")}</h2>
    {list(t("fullWere"), full)}
    {open.length > 0 && list(t("stillOpen"), open)}
    <Button variant="outline" className="min-h-11 rounded-full lg:min-h-9 lg:self-start" onClick={onClose}>{t("gotIt")}</Button>
  </Card>;
}

function InvitationCard({ invitation, busy, change, answered }: { invitation: Invitation; busy: boolean; change: Change; answered: (invitation: Invitation, action: string) => Promise<void> }) {
  const t = useTranslations("ServingInvites"), when = useShiftTime();
  const [adult, setAdult] = useState(false), [blocking, setBlocking] = useState(false);
  const answer = (action: "accept" | "decline" | "block") => change("POST", { id: invitation.id, action, adult }, t(action === "accept" ? "accepted" : "declined")).then((ok) => { if (ok) void answered(invitation, action); });
  return <Card className="gap-4 p-4" data-serving-invitation={invitation.team}>
    <div className="flex items-start gap-3">
      <AppTile app={{ icon: ServingIcon, tone: "blue" }} className="size-10 rounded-xl" />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">{t("invitedTo", { team: invitation.team })}</h2>
        <p className="text-xs text-muted-foreground">{invitation.invitedBy ? t("from", { ministry: invitation.ministryName, name: invitation.invitedBy }) : invitation.ministryName}</p>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("actions", { name: invitation.team })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56"><DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setBlocking(true)}><X aria-hidden="true" />{t("block")}</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
    </div>
    {invitation.shifts.length > 0 && <ul className="divide-y rounded-xl border text-sm">{invitation.shifts.map((shift) => <li key={shift.slotId} className="px-3 py-2">
      <p className="font-medium">{shift.title}</p><p className="text-xs text-muted-foreground tabular-nums">{when(shift.startsAt, shift.endsAt, invitation.timeZone)}</p></li>)}</ul>}
    {/* What the ministry sees, said before the person agrees. */}
    <p className="text-xs text-muted-foreground" data-serving-disclosure="">{t("leadersSee")}</p>
    <Label htmlFor={`adult-${invitation.id}`} className="flex min-h-11 cursor-pointer items-center gap-3 font-normal">
      <Checkbox className="relative after:absolute after:-inset-3.5" id={`adult-${invitation.id}`} checked={adult} onCheckedChange={(checked) => setAdult(checked === true)} />{t("adult")}
    </Label>
    <div className="flex gap-2">
      <Button className="min-h-11 flex-1 lg:min-h-9 lg:flex-none" disabled={!adult || busy} onClick={() => void answer("accept")}>{t("accept")}</Button>
      <Button variant="outline" className="min-h-11 flex-1 lg:min-h-9 lg:flex-none" disabled={busy} onClick={() => void answer("decline")}>{t("decline")}</Button>
    </div>
    {/* It cannot be taken back from here, so it asks first. */}
    <AlertDialog open={blocking} onOpenChange={setBlocking}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("blockTitle", { ministry: invitation.ministryName })}</AlertDialogTitle></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11 lg:min-h-9">{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11 lg:min-h-9" onClick={() => void answer("block")}>{t("block")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Card>;
}

function MinistryServing({ ministry, heading, busy, change, reload }: { ministry: Ministry; heading: boolean; busy: boolean; change: Change; reload: () => void }) {
  const t = useTranslations("ServingInvites"), format = useFormatter(), when = useShiftTime();
  const [leaving, setLeaving] = useState<Ministry["teams"][number] | null>(null), [date, setDate] = useState("");
  // A shift that has started takes no "I'll be there" any more.
  const [opened] = useState(() => Date.now());
  const today = new Intl.DateTimeFormat("fr-CA", { dateStyle: "short" }).format(new Date());
  const ministryId = ministry.ministryId;
  return <section aria-label={ministry.ministryName} className="space-y-4" data-serving-ministry={ministry.ministryName}>
    {heading && <h2 className="text-base font-semibold">{ministry.ministryName}</h2>}
    {ministry.shifts.length > 0 && <Card className="gap-0 overflow-hidden py-0"><ul className="divide-y">{ministry.shifts.map((shift) => <li key={shift.assignmentId} data-serving-shift={shift.title}>
      <Item size="sm" className="min-h-14 flex-nowrap rounded-none border-0 px-4">
        <AppTile app={{ icon: CalendarCheck, tone: "gold" }} className="size-10 rounded-xl" />
        <ItemContent className="min-w-0 gap-0.5">
          <ItemTitle className="block w-full truncate">{shift.title}</ItemTitle>
          <ItemDescription className="text-xs tabular-nums">{t("shiftLine", { when: when(shift.startsAt, shift.endsAt, ministry.timeZone), team: shift.team })}</ItemDescription>
          {shift.cancelled && <><StatusBadge tone="danger" label={t("cancelled")} />{shift.cancelMessage && <p className="text-xs break-words">{shift.cancelMessage}</p>}</>}
          {!shift.cancelled && shift.declineRequested && <Badge variant="outline" className="w-fit">{t("asked")}</Badge>}
          {!shift.cancelled && shift.serviceId && (shift.timeChanged || shift.newDate) && !shift.declineRequested && <Badge variant="secondary" className="w-fit" data-serving-time-changed="">{t(shift.newDate ? "newDate" : "timeChanged")}</Badge>}
          {!shift.cancelled && shift.serviceId && shift.confirmed && <Badge variant="secondary" className="w-fit">{t("coming")}</Badge>}
        </ItemContent>
        {!shift.cancelled && <ItemActions className="shrink-0">
          <Button variant="outline" size="sm" className="max-lg:min-h-11" disabled={busy}
            onClick={() => void change("PUT", { action: shift.declineRequested ? "withdraw" : "decline", ministryId, slotId: shift.slotId }, t("saved"))}>
            {shift.declineRequested ? t("withdraw") : t("cannot")}
          </Button>
        </ItemActions>}
      </Item>
      {!shift.cancelled && shift.serviceId && <div className="flex flex-wrap gap-2 px-4 pb-3">
        {!shift.confirmed && Date.parse(shift.startsAt) > opened && <Button size="sm" className="max-lg:min-h-11" disabled={busy} onClick={() => void change("PUT", { action: "confirm", ministryId, slotId: shift.slotId, startsAt: shift.startsAt }, t("saved"))}>{t("beThere")}</Button>}
        <ServiceOrder ministryId={ministryId} serviceId={shift.serviceId} onAnswered={reload} />
      </div>}
    </li>)}</ul></Card>}

    {ministry.teams.length > 0 && <div className="space-y-2">
      <h3 className="text-sm font-semibold">{t("teams")}</h3>
      <Card className="gap-0 overflow-hidden py-0"><ul className="divide-y">{ministry.teams.map((team) => <li key={team.roleId} data-serving-team={team.name}>
        <Item size="sm" className="min-h-14 flex-nowrap rounded-none border-0 px-4">
          <AppTile app={{ icon: UsersRound, tone: "blue" }} className="size-10 rounded-xl" />
          <ItemContent className="min-w-0"><ItemTitle className="block w-full truncate">{team.name}</ItemTitle></ItemContent>
          <ItemActions className="shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("actions", { name: team.name })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44"><DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setLeaving(team)}><LogOut aria-hidden="true" />{t("leave")}</DropdownMenuItem></DropdownMenuContent>
            </DropdownMenu>
          </ItemActions>
        </Item>
      </li>)}</ul></Card>
    </div>}

    {ministry.teams.length > 0 && <div className="space-y-2" data-serving-away="">
      <h3 className="text-sm font-semibold">{t("away")}</h3>
      <form className="flex items-center gap-2" onSubmit={(event) => { event.preventDefault(); if (date) void change("PUT", { action: "away", ministryId, date }, t("saved")).then((ok) => { if (ok) setDate(""); }); }}>
        <Input type="date" aria-label={t("awayDate")} min={today} value={date} onChange={(event) => setDate(event.target.value)} className="min-h-11 flex-1 lg:min-h-9 lg:max-w-48" />
        <Button type="submit" variant="link" className="min-h-11 lg:min-h-9" disabled={!date || busy}>{t("addDate")}</Button>
      </form>
      {ministry.unavailable.length > 0 && <ul className="flex flex-wrap gap-2">{ministry.unavailable.map((day) => {
        const label = format.dateTime(new Date(`${day}T12:00:00Z`), { day: "numeric", month: "short", timeZone: "UTC" });
        return <li key={day}><Button variant="secondary" size="sm" className="max-lg:min-h-11" disabled={busy} aria-label={t("removeDate", { day: label })}
          onClick={() => void change("PUT", { action: "available", ministryId, date: day }, t("saved"))}>{label}<X aria-hidden="true" /></Button></li>;
      })}</ul>}
    </div>}

    <AlertDialog open={leaving !== null} onOpenChange={(open) => { if (!open) setLeaving(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("leaveTitle", { team: leaving?.name ?? "" })}</AlertDialogTitle></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11 lg:min-h-9">{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11 lg:min-h-9" onClick={() => { if (leaving) void change("PUT", { action: "leave", ministryId, roleId: leaving.roleId }, t("saved")); }}>{t("leave")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
