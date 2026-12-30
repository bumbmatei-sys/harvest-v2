/** Harvest-owned: "Send" and the state after scheduling, from the approved newsletter drawing. The server review, confirmation, reschedule, cancel and copy
 *  are the ones the former Review step used; only the missing things are shown, and the blue button names the number of people the server counted. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, CircleAlert, Clock, Eye, Globe, Send, Users } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AppTile } from "@/components/phone-nav/app-dock";
import { builderMainButton } from "@/components/builder/builder-phone";
import { useCrmRequest } from "@/components/crm/request";
import { useSettings } from "@/components/settings/settings-context";
import { ReviewStatus, type StatusAction } from "@/components/newsletter/review-status";
import { ScheduleTimePicker } from "@/components/newsletter/schedule-time-picker";
import { useRecipientEstimate, type SenderOption, type When } from "@/components/newsletter/send-step";
import type { SenderSetupData } from "@/components/newsletter/sender-setup";
import type { InboxCheck } from "@/lib/email/inbox-check";
import { newsletterMissed } from "@/lib/newsletter-late";
import { formatScheduled, NEWSLETTER_SCHEDULE_HORIZON_MS, scheduleInputValue, zonedSchedule } from "@/lib/newsletter-schedule";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

export type Dispatch = { state: string; version: number; scheduledAt: string | null; timezone: string | null; frozenAt: string | null };
export type TestResult = { ok: boolean; at: number; mailbox?: "ses_staging" | "synthetic"; error?: string } | null;
/** Where a missing thing is fixed. */
export type Place = "audience" | "mail" | "when" | "content" | "design" | "sender" | "links";
type Review = { token: string; version: number; expiresAt: string; estimate: { selected: number; eligible: number } };
type Item = { id: string; level: "pass" | "warn" | "fail"; fix?: { place?: Place; href?: string } };

/** Fixed server conflict codes the screen explains; anything else shows the catalogue message from the server. */
const knownCodes = ["IDENTITY_REQUIRED", "IDENTITY_UNVERIFIED", "SELECTION_REQUIRED", "SELECTION_CHANGED", "SCHEDULE_IN_PAST", "SCHEDULE_TOO_FAR",
  "MAILING_ADDRESS_REQUIRED", "STALE_VERSION", "REVIEW_REQUIRED", "NOT_RESCHEDULABLE"] as const;

/** A row of the drawing: a coloured tile, a name, a line under it, and where it goes. */
export function EditorRow({ icon, tone, title, sub, missing, onClick, id }: { icon: typeof Users; tone: PhoneTone; title: string; sub?: string; /** The line says what is still needed. */ missing?: boolean; /** Absent: the row only says something. */ onClick?: () => void; id?: string }) {
  const Box = onClick ? "button" : "div";
  return <Box type={onClick ? "button" : undefined} onClick={onClick} data-editor-row={id} className="flex min-h-14 w-full items-center gap-3 border-b border-[var(--hv-row-line)] py-2 text-start outline-none last:border-b-0 focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <AppTile app={{ icon, tone }} className="size-9" />
    <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{title}</span>{sub && <span data-missing-row={missing || undefined} className={cn("block truncate text-[13px]", missing ? "text-destructive" : "text-muted-foreground")}>{sub}</span>}</span>
    {onClick && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}
  </Box>;
}

export function SendPanel({ mode, tenantId, campaignId, campaignName, senders, listIds, segmentIds, senderId, replyToId, noSubject, checks, when, timeZone,
  dispatch, onDispatch, testResult, onSendTest, onPlace, onReader, readerName, audienceName, beforeReview, busy }: {
  /** "send": the drawer behind Next. "status": what stands above a scheduled or finished email. */ mode: "send" | "status";
  tenantId: string; campaignId: string; campaignName: string; senders: SenderOption[]; listIds: string[]; segmentIds: string[];
  senderId: string | null; replyToId: string | null; noSubject: boolean; checks: InboxCheck[]; when: When; timeZone: string;
  dispatch: Dispatch; onDispatch: (next: Partial<Dispatch>) => void; testResult: TestResult; onSendTest: () => Promise<void>;
  onPlace: (place: Place) => void; onReader: () => void; readerName: string; audienceName: string; beforeReview: () => Promise<number | null>; busy: boolean;
}) {
  const t = useTranslations("NewsletterCampaigns.review"), c = useTranslations("NewsletterCampaigns.checks"), s = useTranslations("NewsletterCampaigns.status");
  const locale = useLocale(), request = useCrmRequest(), router = useRouter(), settings = useSettings();
  const { estimate, failed } = useRecipientEstimate(tenantId, listIds, segmentIds);
  const [review, setReview] = useState<Review | null>(null), [working, setWorking] = useState(false), [error, setError] = useState("");
  const [testing, setTesting] = useState(false), [cancelOpen, setCancelOpen] = useState(false);
  const [changing, setChanging] = useState(false), [newAt, setNewAt] = useState(() => dispatch.scheduledAt ? scheduleInputValue(dispatch.scheduledAt, dispatch.timezone ?? timeZone) : "");
  const [domainInfo, setDomainInfo] = useState<{ tenantId: string; ready: boolean; domain: string | null } | null>(null);
  // The clock for the time check, refreshed every 30 seconds so a time that passes while the screen is open turns into a problem.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (mode !== "send") return;
    let active = true;
    let seq = 0;
    const load = async () => {
      const current = ++seq;
      const result = await request<SenderSetupData>(`/api/workspaces/${tenantId}/newsletter/sender-setup`, { method: "GET" });
      if (!active || current !== seq || !result.ok) return;
      const verified = result.data.domains.find((d) => d.status === "verified" && !d.revokedAt);
      setDomainInfo({ tenantId, ready: Boolean(result.data.readiness.domain || verified), domain: verified?.domain ?? null });
    };
    void load();
    const onDomainsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ tenantId?: string }>).detail;
      if (detail?.tenantId === tenantId) void load();
    };
    window.addEventListener("harvest:newsletter-domains-changed", onDomainsChanged);
    return () => {
      active = false;
      window.removeEventListener("harvest:newsletter-domains-changed", onDomainsChanged);
    };
  }, [mode, request, tenantId]);
  const currentDomain = domainInfo?.tenantId === tenantId ? domainInfo : null;
  const openDomains = () => {
    if (settings) settings.open("domains", null, true);
    else router.push("?settings=domains");
  };
  const base = `/api/workspaces/${tenantId}/newsletter/campaigns/${campaignId}`;
  const audienceHref = `/workspaces/${tenantId}/newsletter/audience`;
  const zone = dispatch.timezone ?? timeZone;
  const schedule = when.mode === "later" ? zonedSchedule(when.at, timeZone) : null;
  const level = (id: InboxCheck["id"]) => checks.find((check) => check.id === id)?.level ?? "pass";
  const timeLevel = (at: string): Item["level"] => {
    const ms = Date.parse(at);
    return Number.isNaN(ms) || ms <= now || ms > now + NEWSLETTER_SCHEDULE_HORIZON_MS ? "fail" : "pass";
  };
  const items: Item[] = [
    { id: "audience", level: listIds.length ? "pass" : "fail", fix: { place: "audience" } },
    { id: "recipients", level: !listIds.length || !estimate ? (failed ? "fail" : "warn") : estimate.eligible > 0 ? "pass" : "fail", fix: { href: audienceHref } },
    { id: "subject", level: noSubject || level("subject") === "fail" ? "fail" : "pass", fix: { place: "mail" } },
    { id: "content", level: level("content"), fix: { place: "content" } },
    { id: "links", level: level("links"), fix: { place: "links" } },
    { id: "address", level: level("address"), fix: { place: "design" } },
    { id: "unsubscribe", level: "pass" },
    { id: "sender", level: senderId && replyToId ? "pass" : "fail", fix: { place: senders.length ? "mail" : "sender" } },
    { id: "time", level: when.mode === "now" ? "fail" : schedule ? timeLevel(schedule.at) : "fail", fix: { place: "when" } },
    { id: "preview", level: level("preview") === "pass" ? "pass" : "warn", fix: { place: "mail" } },
    { id: "imageAlt", level: level("imageAlt"), fix: { place: "content" } },
  ];
  const blocking = items.filter((item) => item.level === "fail");
  const ready = blocking.length === 0 && !busy;
  const scheduled = dispatch.state === "scheduled", finished = !["draft", "reviewed", "scheduled"].includes(dispatch.state);
  // A newsletter a day past its time never goes, so it is not called scheduled.
  const [openedAt] = useState(() => Date.now());
  const missed = newsletterMissed(dispatch.state, dispatch.scheduledAt, openedAt);

  const explain = (result: { error: string; details?: Record<string, string | number> }) => {
    const code = String(result.details?.code ?? "");
    return (knownCodes as readonly string[]).includes(code) ? t(`errors.${code}` as "errors.STALE_VERSION") : result.error;
  };

  /** A schedule whose answer was lost has happened: the screen shows it instead of saying the email changed. */
  async function alreadyScheduled() {
    const now = await request<{ state: string; version: number; scheduledAt: string | null; timezone: string | null; frozenAt?: string | null }>(base, { method: "GET" });
    if (!now.ok || now.data.state !== "scheduled" || !now.data.scheduledAt) return false;
    setReview(null); setError("");
    onDispatch({ state: now.data.state, version: now.data.version, scheduledAt: now.data.scheduledAt, timezone: now.data.timezone, frozenAt: now.data.frozenAt ?? new Date().toISOString() });
    setNewAt(scheduleInputValue(now.data.scheduledAt, now.data.timezone ?? zone));
    return true;
  }
  async function startSchedule() {
    if (!schedule || working) return;
    setError(""); setWorking(true);
    try {
      // The revision just stored, not the one this screen was drawn with.
      const version = await beforeReview();
      if (version === null) { if (!await alreadyScheduled()) setError(t("errors.notSaved")); return; }
      const result = await request<Review>(`${base}/review`, { method: "POST", body: { version, dispatch: { mode: "schedule", schedule } } });
      if (!result.ok) { if (!await alreadyScheduled()) setError(explain(result)); return; }
      onDispatch({ state: "reviewed", version: result.data.version });
      setReview(result.data);
    } finally { setWorking(false); }
  }
  async function confirmSchedule() {
    if (!review || !schedule) return;
    const result = await request<{ state: string; version: number; scheduledAt: string; timezone: string }>(`${base}/schedule`, { method: "POST",
      body: { version: review.version, token: review.token, dispatch: { mode: "schedule", schedule } } });
    if (!result.ok) { if (!await alreadyScheduled()) { setReview(null); setError(explain(result)); } return; }
    setReview(null);
    onDispatch({ state: result.data.state, version: result.data.version, scheduledAt: result.data.scheduledAt, timezone: result.data.timezone, frozenAt: new Date().toISOString() });
    setNewAt(scheduleInputValue(result.data.scheduledAt, result.data.timezone));
  }
  async function reschedule() {
    const next = zonedSchedule(newAt, zone);
    if (!next) { setError(t("errors.SCHEDULE_IN_PAST")); return; }
    setError(""); setWorking(true);
    const result = await request<{ version: number; scheduledAt: string; timezone: string }>(`${base}/reschedule`, { method: "POST", body: { version: dispatch.version, schedule: next } });
    setWorking(false);
    if (!result.ok) { setError(explain(result)); return; }
    onDispatch({ version: result.data.version, scheduledAt: result.data.scheduledAt, timezone: result.data.timezone });
    setChanging(false);
  }
  async function cancel(): Promise<string | void> {
    const result = await request<{ state: string; version: number }>(`${base}/cancel`, { method: "POST", body: { version: dispatch.version } });
    if (!result.ok) return explain(result);
    onDispatch({ state: result.data.state, version: result.data.version });
  }
  async function duplicate() {
    setWorking(true);
    const result = await request<{ id: string }>(`${base}/duplicate`, { method: "POST", body: { name: t("copyName", { name: campaignName }).slice(0, 100) } });
    setWorking(false);
    if (result.ok) router.push(`/workspaces/${tenantId}/newsletter/campaigns/${result.data.id}`); else setError(explain(result));
  }
  async function test() { setTesting(true); try { await onSendTest(); } finally { setTesting(false); } }

  const checkText = (item: Item) => item.id === "imageAlt" ? c(`imageAlt.${item.level === "pass" ? "pass" : "warn"}`, { count: checks.find((x) => x.id === "imageAlt")?.count ?? 0 })
    : t(`items.${item.id}.${item.level}` as "items.audience.pass", { count: checks.find((x) => x.id === item.id)?.count ?? 0 });
  const scheduledParts = (iso: string) => {
    try {
      const at = new Date(iso);
      return { date: new Intl.DateTimeFormat(locale, { timeZone: zone, weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(at),
        time: new Intl.DateTimeFormat(locale, { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(at) };
    } catch { return { date: iso.slice(0, 10), time: iso.slice(11, 16) }; }
  };
  const statusActions: StatusAction[] = [
    ...(scheduled && !changing && !missed ? [{ id: "change" as const, label: t("changeTime"), onClick: () => setChanging(true) }] : []),
    ...(scheduled ? [{ id: "cancel" as const, label: t("cancelSchedule"), onClick: () => setCancelOpen(true) }] : []),
    ...(finished || scheduled ? [{ id: "duplicate" as const, label: t("duplicate"), onClick: () => void duplicate(), disabled: working }] : []),
  ];
  const share = estimate?.selected ? Math.round((estimate.eligible / estimate.selected) * 100) : 0;
  const whenText = scheduled && dispatch.scheduledAt ? formatScheduled(dispatch.scheduledAt, zone, locale) : schedule ? formatScheduled(schedule.at, timeZone, locale) : t("noTime");
  // Audience and time have their own rows above, which say what is wrong there.
  const rowOnly = ["audience", "recipients", "time"], missing = items.filter((item) => item.level === "fail" && !rowOnly.includes(item.id));
  const audienceMissing = !listIds.length ? t("nobody") : failed ? t("countFailed") : estimate && estimate.eligible === 0 ? t("nobodyCan") : "";
  const timeMissing = items.some((item) => item.id === "time" && item.level === "fail") ? (schedule ? t("items.time.fail", { count: 0 }) : t("noTime")) : "";
  const errorLine = error && <Alert variant="destructive" role="alert" data-review-error><AlertDescription>{error}</AlertDescription></Alert>;
  const testTime = testResult ? new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(testResult.at) : "";
  const test_ = testResult
    ? (testResult.ok
      ? t(testResult.mailbox === "ses_staging" ? "testSentStaging" : "testSent", { time: testTime })
      : (testResult.error || t("testFailed")))
    : undefined;

  const status = <ReviewStatus title={t("statusTitle")} state={dispatch.state} stateLabel={s((missed ? "missed" : dispatch.state) as "draft")}
    tone={missed ? "danger" : scheduled ? "live" : dispatch.state === "cancelled" ? "off" : "warn"} moreLabel={t("moreActions")}
    description={missed ? t("missed") : scheduled ? t("queued") : dispatch.state === "cancelled" ? t("cancelledBody") : undefined}
    stats={scheduled && dispatch.scheduledAt ? [{ key: "date", label: t("statusDate"), value: scheduledParts(dispatch.scheduledAt).date },
      { key: "time", label: t("statusTime"), value: scheduledParts(dispatch.scheduledAt).time }, { key: "zone", label: t("statusZone"), value: zone }] : undefined}
    recipients={scheduled && estimate && listIds.length ? { label: t("recipients"), value: t("statusOf", { eligible: estimate.eligible, selected: estimate.selected }),
      percent: share, percentLabel: t("statusPercent", { percent: share }), progressLabel: t("recipientsProgress") } : undefined}
    actions={statusActions}>
    {scheduled && changing && <div className="space-y-3" data-change-time>
      <ScheduleTimePicker id="nl-new-at" legend={t("newTime")} timeLabel={t("newTimeOfDay")} describedBy="nl-new-at-zone" timeZone={zone} value={newAt} onChange={setNewAt} />
      <p id="nl-new-at-zone" className="text-sm text-muted-foreground">{t("zone", { zone })}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" aria-disabled={working || undefined} onClick={() => void reschedule()}>{working && <Spinner decorative />}{t("saveTime")}</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setChanging(false)}>{t("keepTime")}</Button></div>
    </div>}
  </ReviewStatus>;

  return <div className="space-y-3" data-send-panel={mode}>
    {errorLine}
    {mode === "status" ? <div className="space-y-3" data-sending-off="">{status}
      {/* A newsletter that was not sent needs one thing: a new time. */}
      {missed && !changing && <Button type="button" className={cn(builderMainButton, "h-[50px]")} onClick={() => setChanging(true)} data-change-missed="">{t("changeTime")}</Button>}{!scheduled && <p className="text-center text-xs text-muted-foreground">{t("offShort")}</p>}</div> : <>
      <div>
        <EditorRow id="send-audience" icon={Users} tone="green" title={audienceName} missing={audienceMissing !== ""} sub={audienceMissing || (!estimate ? t("counting") : t("saidYes", { count: estimate.eligible }))} onClick={() => onPlace("audience")} />
        <EditorRow id="send-when" icon={Clock} tone="violet" title={t("when")} missing={timeMissing !== ""} sub={timeMissing || whenText} onClick={() => onPlace("when")} />
        <EditorRow id="send-reader" icon={Eye} tone="blue" title={t("seeAs", { name: readerName })} onClick={onReader} />
        <EditorRow id="send-test" icon={Send} tone="orange" title={t("sendTest")} sub={testing ? t("counting") : test_} onClick={() => { if (!testing) void test(); }} />
        {currentDomain && <EditorRow
          id="send-domain"
          icon={Globe}
          tone={currentDomain.ready ? "teal" : "rose"}
          title={t("configureDomain")}
          missing={!currentDomain.ready}
          sub={currentDomain.ready ? (currentDomain.domain ? t("domainReadyNamed", { domain: currentDomain.domain }) : t("domainReady")) : t("domainMissing")}
          onClick={openDomains}
        />}
      </div>
      <p role="status" className="sr-only" data-test-result={testResult ? (testResult.ok ? "sent" : "failed") : "none"}>{test_}</p>
      {missing.length > 0 && <ul className="overflow-hidden rounded-2xl border" aria-label={t("checklist")} data-missing="">{missing.map((item) => <li key={item.id} className="border-b border-[var(--hv-row-line)] last:border-b-0" data-blocking={item.id}>
        {item.fix?.href ? <Link href={item.fix.href} className="flex min-h-12 items-center gap-3 px-3 text-sm"><CircleAlert aria-hidden="true" className="size-4 shrink-0 text-destructive" /><span className="min-w-0 flex-1">{checkText(item)}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></Link>
          : <button type="button" onClick={() => item.fix?.place && onPlace(item.fix.place)} className="flex min-h-12 w-full items-center gap-3 px-3 text-start text-sm"><CircleAlert aria-hidden="true" className="size-4 shrink-0 text-destructive" /><span className="min-w-0 flex-1">{checkText(item)}</span><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></button>}
      </li>)}</ul>}
      <Button type="button" className={cn(builderMainButton, "h-[50px]")} disabled={!ready} aria-busy={working || undefined} onClick={() => void startSchedule()} data-schedule-button>
        {working && <Spinner decorative />}{estimate && listIds.length ? t("scheduleFor", { count: estimate.eligible }) : t("schedule")}</Button>
      <p className="text-center text-xs text-muted-foreground" data-sending-off>{t("offShort")}</p>
    </>}
    <ConfirmDialog open={review !== null} onOpenChange={(open) => { if (!open) setReview(null); }} tone="neutral" title={t("confirmTitle", { count: review?.estimate.eligible ?? 0 })}
      description={review && schedule ? t("confirmBody", { eligible: review.estimate.eligible, selected: review.estimate.selected, when: formatScheduled(schedule.at, timeZone, locale), zone: timeZone }) : undefined}
      confirmLabel={t("confirm")} cancelLabel={t("back")} busyLabel={t("scheduling")} onConfirm={confirmSchedule} />
    <ConfirmDialog open={cancelOpen} onOpenChange={setCancelOpen} title={t("cancelTitle")} description={t("cancelDescription")} confirmLabel={t("cancelConfirm")} cancelLabel={t("keepScheduled")} onConfirm={cancel} />
  </div>;
}
