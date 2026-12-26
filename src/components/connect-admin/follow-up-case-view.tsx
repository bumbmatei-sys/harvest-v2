/** Harvest-owned composition of the shared phone header and drawer, avatar and buttons: one follow-up case (drawings screens-4 `case` and `dcase`). Assigning, the plan, permission and "Invite to something" are the case's own parts, each in a drawer. No new kit code. */
"use client";
import Link from "next/link";
import { Fragment, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Ellipsis, Mail, MessageSquare, Phone, Plus, Send, User, X } from "lucide-react";
import { BuilderHeader, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { ReferChurchDialog } from "@/components/church-referrals/refer-church-dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { InitialsCircle } from "@/components/initials-circle";
import { NextStepForm } from "@/components/next-step/next-step";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useRequest } from "@/hooks/use-request";
import { stateBadge } from "./follow-up-badge";
import type { FollowUpCaseState, FollowUpPlanned } from "@/lib/follow-up-cases";
import { consequentialMoves, type CaseActions } from "@/lib/follow-up-ui";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { FollowUpOffer, FollowUpOfferTarget } from "@/server/follow-up-offers";
import { FollowUpCaseActions } from "./follow-up-case-actions";
import { FollowUpOfferCard } from "./follow-up-offer";
import { FollowUpPlan } from "./follow-up-plan";
import { readAgainIfReachable } from "@/hooks/use-once";

export type CasePermission = { channel: "email" | "sms" | "social" | null; since: string };
export type CaseChannel = { channel: "email" | "sms" | "social"; status: "allowed" | "notAllowed" | "notAsked"; since: string | null };
export type FollowUpCaseViewProps = {
  tenantId: string; caseId: string; version: number; state: FollowUpCaseState; step: number;
  /** Null for someone who may not open the person. */ name: string | null; personHref: string | null; asked: string;
  assigneeId: string | null; assigneeName: string | null; currentUserId: string; members: { id: string; name: string }[]; actions: CaseActions;
  planned: FollowUpPlanned; plannedText: string; canPlan: boolean;
  offers: { canAsk: boolean; offers: FollowUpOffer[]; targets: FollowUpOfferTarget[] } | null;
  /** Null when this person's permissions may not be read. */ permissions: CasePermission[] | null; channels: CaseChannel[] | null;
  canTask: boolean; canRefer: boolean; children: { consent: React.ReactNode; timeline: React.ReactNode };
};

const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const row = "flex min-h-16 w-full items-center gap-3 border-b border-[var(--hv-row-line)] px-4 py-2 text-start outline-none last:border-b-0 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";
const tile = "flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--hv-tile-fg)]";
const channelIcon = { email: Mail, sms: Phone, social: MessageSquare };
const circle = (name: string) => <InitialsCircle name={name || "?"}>{name ? undefined : <User aria-hidden="true" className="size-4" />}</InitialsCircle>;
type Panel = "menu" | "assign" | "consent" | "plan" | "offer";

export function FollowUpCaseView(props: FollowUpCaseViewProps) {
  const { tenantId, caseId, version, state, step, name, personHref, actions, permissions, channels, offers, children } = props;
  const t = useTranslations("FollowUp"), referral = useTranslations("ChurchReferrals.refer"), next = useTranslations("NextStep"), common = useTranslations("ComponentsAppShell"), request = useRequest(), router = useRouter();
  const [panel, setPanel] = useState<Panel | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [task, setTask] = useState(false), [refer, setRefer] = useState(false);
  const back = `/workspaces/${tenantId}/connect/follow-up`;
  const person = name ?? t("request");

  /** One or more state moves in a row, each with the version the one before returned. */
  async function move(...steps: CaseActions["moves"]) {
    setBusy(true); setError("");
    let at = version;
    for (const to of steps) {
      const result = await request<{ version: number }>(`/api/workspaces/${tenantId}/followup-cases/${caseId}`, { method: "PATCH", body: { to, version: at } });
      if (!result.ok) {
        const reason = typeof result.details?.reason === "string" ? result.details.reason : "";
        const text = reason === "stale" || reason === "illegal_transition" || reason === "consent_not_in_effect" ? t(`errors.${reason}`) : result.error;
        setError(text); setBusy(false); void readAgainIfReachable(() => router.refresh()); return text;
      }
      at = result.data.version;
    }
    setBusy(false); setPanel(null); notify.success(t("updated")); router.refresh();
  }
  const can = (to: CaseActions["moves"][number]) => actions.moves.includes(to);
  // The two things done most: tried and not reached, or connected. Each makes the steps the server asks for on the way.
  const tried: CaseActions["moves"] = state === "attempted" ? [] : ["attempted"];
  const reachable = state === "attempted" ? can("connected") : (state === "assigned" || state === "no_response") && can("attempted");
  const notReached = state === "attempted" ? can("no_response") : state === "assigned" && can("attempted");
  const needsOwner = (state === "requested" && can("awaiting_assignment")) || (state === "awaiting_assignment" && actions.assign);
  const assign = async () => { if (state === "requested") { if (await move("awaiting_assignment")) return; } setPanel("assign"); };
  const buttons = (className: string) => <>
    {notReached && <Button type="button" variant="outline" data-round="" className={cn(className, "bg-card shadow-soft")} disabled={busy} onClick={() => void move(...tried, "no_response")}>{t("notReached")}</Button>}
    {reachable && <Button type="button" data-round="" className={className} disabled={busy} onClick={() => void move(...tried, "connected")}>{t("states.connected")}</Button>}
    {needsOwner && <Button type="button" data-round="" className={className} disabled={busy} onClick={() => void assign()}>{t("assign")}</Button>}
    {state === "connected" && can("closed") && <ConfirmDialog tone="neutral" title={t("confirm.closed.title")} description={t("confirm.closed.description")} confirmLabel={t("moves.closed")} cancelLabel={t("cancel")} onConfirm={() => move("closed")}
      trigger={<Button type="button" data-round="" className={className} disabled={busy}>{t("moves.closed")}</Button>} />}
  </>;
  const hasMain = notReached || reachable || needsOwner || (state === "connected" && can("closed"));

  const personRow = (className: string, sub: string) => personHref
    ? <Link href={personHref} className={cn(row, className)} data-case-person="">{circle(name ?? "")}<span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{person}</span><span className="block truncate text-xs text-muted-foreground">{sub}</span></span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></Link>
    : <div className={cn(row, className)} data-case-person="">{circle("")}<span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{person}</span><span className="block truncate text-xs text-muted-foreground">{sub}</span></span></div>;
  const tracker = <ol aria-label={t("trackerLabel")} className="grid grid-cols-4 gap-1.5 px-4 py-3">{(["asked", "assigned", "called", "connected"] as const).map((id, index) => <li key={id} aria-current={index === step ? "step" : undefined} className="min-w-0 text-center">
    <span aria-hidden="true" className={cn("block h-1.5 rounded-full", index <= step ? "bg-primary" : "bg-muted")} />
    <span className={cn("mt-1.5 block truncate text-xs", index === step ? "font-semibold" : "text-muted-foreground")}>{t(`steps.${id}`)}</span></li>)}</ol>;
  const assigneeRow = actions.assign || actions.unassign
    ? <button type="button" className={row} onClick={() => setPanel("assign")} data-case-assignee="">{circle(props.assigneeName ?? "")}{assigneeText()}<ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></button>
    : <div className={row} data-case-assignee="">{circle(props.assigneeName ?? "")}{assigneeText()}</div>;
  function assigneeText() {
    return <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{props.assigneeName ?? t("nobodyYet")}</span><span className="block text-xs text-muted-foreground">{t("looksAfter")}</span></span>;
  }
  const action = (icon: React.ReactNode, tone: string, title: string, sub: string, open: Panel, mark: string) => <button type="button" className={row} onClick={() => setPanel(open)} data-case-row={mark}>
    <span className={cn(tile, tone)}>{icon}</span><span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{title}</span><span className="block truncate text-xs text-muted-foreground">{sub}</span></span>
    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></button>;
  // Only real permission is named: each channel this person said yes to, or that there is none.
  const consentRows = permissions && (permissions.length ? permissions.map((item) => { const Icon = item.channel ? channelIcon[item.channel] : Send;
    return <Fragment key={item.channel ?? "any"}>{action(<Icon aria-hidden="true" className="size-5" />, "bg-[var(--hv-tile-green)]", t(`mayBe.${item.channel ?? "any"}`), t("allowedOn", { date: item.since }), "consent", "consent")}</Fragment>; })
    : action(<Send aria-hidden="true" className="size-5" />, "bg-[var(--hv-tile-orange)]", t("noPermission"), t("noPermissionHint"), "consent", "consent"));
  const planRow = props.canPlan && action(<CalendarDays aria-hidden="true" className="size-5" />, "bg-[var(--hv-tile-blue)]", t("plan.title"), props.plannedText || t("plan.none"), "plan", "plan");
  const offerRow = offers && (offers.offers.length > 0 || (offers.canAsk && offers.targets.length > 0)) && action(<Plus aria-hidden="true" className="size-5" />, "bg-[var(--hv-tile-violet)]", t("offer.title"),
    offers.offers.length ? offers.offers.map((item) => `${item.title}: ${t(`offer.status.${item.status}`)}`).join(", ") : t("offer.hint"), "offer", "offer");
  const closeRow = state !== "connected" && can("closed") && <ConfirmDialog tone="neutral" title={t("confirm.closed.title")} description={t("confirm.closed.description")} confirmLabel={t("moves.closed")} cancelLabel={t("cancel")} onConfirm={() => move("closed")}
    trigger={<button type="button" className={row}><span className={cn(tile, "bg-muted-foreground")}><X aria-hidden="true" className="size-5" /></span><span className="min-w-0 flex-1 text-[15px] font-semibold">{t("closeWithout")}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></button>} />;
    // The computer lists each way of reaching the person, as drawn, with where it stands.
  const channelRows = channels && channels.map((item) => { const Icon = channelIcon[item.channel];
    return <button key={item.channel} type="button" className={row} onClick={() => setPanel("consent")} data-case-channel={item.channel}>
      <span className={cn(tile, item.status === "allowed" ? "bg-[var(--hv-tile-green)]" : "bg-[var(--hv-tile-blue)]")}><Icon aria-hidden="true" className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{t(`channels.${item.channel}`)}</span>
        <span className="block truncate text-xs text-muted-foreground">{item.since ? t("sinceDate", { date: item.since }) : t("notAskedYet")}</span></span>
      <Badge className={item.status === "allowed" ? stateBadge("connected").className : "bg-muted text-foreground"}>{t(`permission.${item.status}`)}</Badge></button>; });
  // A yes recorded without saying how cannot be put under a channel: the computer then says what the phone says.
  const computerRows = permissions?.some((item) => item.channel === null) ? consentRows : channelRows;
  const problem = error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>;

  return <div className={cn("flex flex-col gap-4", hasMain && "max-lg:pb-28")} data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="editor" data-follow-up-case="">
    <div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={back} menu={<PhoneRoundButton label={t("more")} onClick={() => setPanel("menu")} data-case-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>} /></div>
    <h1 className="sr-only lg:hidden">{person}</h1>
    <div className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <h1 className="min-w-0 truncate text-2xl font-bold tracking-tight">{person}</h1>
      <div className="flex shrink-0 items-center gap-2"><PhoneRoundButton label={t("more")} onClick={() => setPanel("menu")} data-case-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>
        {buttons("h-11 rounded-full px-6 text-[15px] font-semibold")}</div>
    </div>
    {problem}
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6">
      <div className="flex min-w-0 flex-col gap-4">
        <div className={card}>{personRow("lg:hidden", props.asked)}{tracker}
          {(state === "closed" || state === "withdrawn") && <p className="border-t border-[var(--hv-row-line)] px-4 py-2 text-center text-sm font-medium" data-case-ended="">{t(`states.${state}`)}</p>}</div>
        <div className={cn(card, "lg:hidden")}>{assigneeRow}{consentRows}{planRow}{offerRow}</div>
        <section aria-labelledby="so-far" className="flex flex-col gap-2"><h2 id="so-far" className="px-1 text-sm font-medium text-muted-foreground">{t("soFar")}</h2>
          <div className={cn(card, "p-4")}>{children.timeline}</div></section>
      </div>
      <div className="flex min-w-0 flex-col gap-4 max-lg:hidden">
        <div className={card}>{personRow("", personHref ? t("openPerson") : props.asked)}{assigneeRow}</div>
        {computerRows && <section aria-label={t("contactedBy")} className="flex flex-col gap-2"><h2 className="px-1 text-sm font-medium text-muted-foreground">{t("contactedBy")}</h2><div className={card}>{computerRows}</div></section>}
        {(planRow || offerRow) && <div className={card}>{planRow}{offerRow}</div>}
        {closeRow && <div className={card}>{closeRow}</div>}
      </div>
    </div>
    {hasMain && <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-[var(--hv-row-line)] bg-background px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden">{buttons(cn(builderMainButton, "w-auto flex-1"))}</div>}

    <PhoneSheet open={panel !== null} onOpenChange={(open) => { if (!open) setPanel(null); }}>
      {panel === "menu" && <PhoneSheetContent fit title={person} closeLabel={common("phoneBack")} className="max-h-[90dvh] overflow-y-auto" data-case-sheet="menu">
        {problem}
        {actions.moves.map((to) => consequentialMoves.includes(to)
          ? <ConfirmDialog key={to} tone={to === "withdrawn" ? "destructive" : "neutral"} title={t(`confirm.${to}.title` as "confirm.closed.title")} description={t(`confirm.${to}.description` as "confirm.closed.description")} confirmLabel={t(`moves.${to}`)} cancelLabel={t("cancel")} onConfirm={() => move(to)}
            trigger={<button type="button" className={cn(phoneSheetOption, to === "withdrawn" && "text-destructive")} disabled={busy}>{t(`moves.${to}`)}</button>} />
          : <button key={to} type="button" className={phoneSheetOption} disabled={busy} onClick={() => void move(to)}>{t(`moves.${to}`)}</button>)}
        {(actions.assign || actions.unassign) && <button type="button" className={phoneSheetOption} onClick={() => setPanel("assign")}>{props.assigneeId ? t("reassign") : t("assign")}</button>}
        {props.canTask && <button type="button" className={phoneSheetOption} onClick={() => { setPanel(null); setTask(true); }}>{t("followUpTask")}</button>}
        {props.canRefer && <button type="button" className={phoneSheetOption} onClick={() => { setPanel(null); setRefer(true); }} data-refer-church-open="">{referral("open")}</button>}
      </PhoneSheetContent>}
      {panel === "assign" && <PhoneSheetContent fit title={t("looksAfter")} closeLabel={common("phoneBack")} data-case-sheet="assign">
        <FollowUpCaseActions tenantId={tenantId} caseId={caseId} version={version} assigneeId={props.assigneeId} currentUserId={props.currentUserId} members={props.members} actions={{ ...actions, assign: actions.assign || state === "awaiting_assignment", moves: [] }} />
      </PhoneSheetContent>}
      {panel === "consent" && <PhoneSheetContent fit title={t("contactedBy")} closeLabel={common("phoneBack")} className="max-h-[90dvh] overflow-y-auto" data-case-sheet="consent">{children.consent}</PhoneSheetContent>}
      {panel === "plan" && <PhoneSheetContent fit title={t("plan.title")} closeLabel={common("phoneBack")} data-case-sheet="plan">
        {/* No key: an older server answer landing late must not rebuild the drawer and undo what was just picked. */}
        <div className={cn("flex flex-col gap-4", builderFields)}>
          <FollowUpPlan tenantId={tenantId} caseId={caseId} version={version} {...props.planned} />
          <Button type="button" className={cn(builderMainButton, "bg-foreground text-background hover:bg-foreground/90")} onClick={() => setPanel(null)}>{t("done")}</Button>
        </div>
      </PhoneSheetContent>}
      {panel === "offer" && offers && <PhoneSheetContent fit title={t("offer.title")} closeLabel={common("phoneBack")} data-case-sheet="offer">
        <FollowUpOfferCard tenantId={tenantId} caseId={caseId} {...offers} />
      </PhoneSheetContent>}
    </PhoneSheet>
    {task && <NextStepForm tenantId={tenantId} action={{ label: "followUpTask", kind: "reminder", what: next("what.followUp", { name: person }) }} onClose={() => setTask(false)} />}
    {props.canRefer && <ReferChurchDialog tenantId={tenantId} open={refer} onOpenChange={(open) => { setRefer(open); if (!open) router.refresh(); }} onSent={() => notify.success(referral("sent"), { id: "referral-sent" })} />}
  </div>;
}
