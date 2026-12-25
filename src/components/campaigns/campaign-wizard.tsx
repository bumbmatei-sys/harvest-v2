"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Camera, ChevronRight, CircleAlert, Ellipsis, Flag, HandCoins, ListChecks, MapPin, Type, Users, Wrench, type LucideIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { accentVars } from "@/components/accent-icon";
import { Spinner } from "@/components/ui/spinner";
import { builderFields, builderMainButton, BuilderHeader } from "@/components/builder/builder-phone";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { EventCoverPicker, type CoverChange } from "@/components/events/event-cover-picker";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { CampaignTypeArt } from "@/components/campaigns/campaign-type-art";
import { BasicsStep, PlaceStep, TypeStep, type SetStep } from "@/components/campaigns/wizard-steps";
import { TeamsStep, type WizardPerson } from "@/components/campaigns/teams-step";
import { ToolsStep } from "@/components/campaigns/tools-step";
import { BudgetStep } from "@/components/campaigns/budget-step";
import { ConnectStep } from "@/components/campaigns/connect-step";
import { StarterList } from "@/components/campaigns/starter-list";
import { startersFor, unticked } from "@/lib/campaign-starters";
import { draftPersonKey } from "@/lib/serving-teams";
import { useAutosave, type AutosaveResult } from "@/hooks/use-autosave";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { Issue, WizardStep } from "@/lib/campaign-wizard";
import { adoptServer, currencyDigits, dirtySteps, formFromDraft, isEditable, issuesOf, outreachKeys, parseMoney, stepPayload, type DraftView, type EditableStep, type InvitationView } from "@/lib/campaign-wizard-form";
import type { PhoneTone } from "@/lib/phone-apps";
import { formatCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";

/** What a row of the page opens. "starters" and "cover" are not saved steps. */
type Section = Exclude<WizardStep, "review"> | "starters" | "cover";
const sectionOf = (step: string): Section => step === "review" ? "starters" : step as Section;

type SaveState = "saved" | "saving" | "dirty" | "error" | "invalid" | "conflict";

/** The save state under the title: a polite live region, so "Saved" is announced without moving focus. */
function SaveStatus({ state }: { state: SaveState }) {
  const t = useTranslations("CampaignWizard");
  const Icon = state === "saved" || state === "saving" ? null : CircleAlert;
  return <span role="status" aria-live="polite" data-save-state={state} className="inline-flex min-h-5 items-center gap-1.5">
    {state === "saving" ? <Spinner decorative size="sm" /> : Icon && <Icon className="size-3.5" aria-hidden="true" />}{state === "saved" ? t("page.draftSaved") : t(`save.${state === "dirty" ? "unsaved" : state}`)}</span>;
}

/** One row of the page: its tile, name, what is in it (under the name or at the end), and a chevron. */
function Row({ id, icon, tone, label, detail, value, problem, onOpen }: { id: Section; icon: LucideIcon; tone: PhoneTone; label: string; detail?: string; value?: string; problem?: boolean; onOpen: (id: Section) => void }) {
  const t = useTranslations("CampaignWizard.page");
  return <li className="relative not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border not-last:after:content-['']">
    <button type="button" onClick={() => onOpen(id)} data-project-row={id} className="flex min-h-15 w-full min-w-0 items-center gap-3 px-4 py-2 text-start outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset">
      <AppTile app={{ icon, tone }} className="size-9" />
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{label}</span>
        {(detail || problem) && <span className={cn("block truncate text-sm", problem ? "text-destructive" : "text-muted-foreground")}>{problem ? t("needsAttention") : detail}</span>}</span>
      {value && <span className="shrink-0 text-sm text-muted-foreground">{value}</span>}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </button></li>;
}

export function CampaignWizard({ tenantId, initial, canDiscard, listHref, people }: { tenantId: string; initial: DraftView; canDiscard: boolean; listHref: string; people: WizardPerson[] }) {
  const t = useTranslations("CampaignWizard"), tp = useTranslations("CampaignWizard.page"), common = useTranslations("ComponentsAppShell"), format = useFormatter(), locale = useLocale(), request = useRequest(), router = useRouter();
  const endpoint = `/api/workspaces/${tenantId}/campaigns/drafts/${initial.id}`;
  const [draft, setDraft] = useState(initial), [form, setForm] = useState(() => formFromDraft(initial));
  const [open, setOpen] = useState<Section | null>(null), [pressed, setPressed] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved"), [error, setError] = useState(""), [attempted, setAttempted] = useState<Partial<Record<EditableStep, boolean>>>({});
  const [skipped, setSkipped] = useState<string[]>([]);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]), [finishing, setFinishing] = useState(false), [discarding, setDiscarding] = useState(false), [coverBusy, setCoverBusy] = useState(false), [confirmLeave, setConfirmLeave] = useState(false);
  const formRef = useRef(form), draftRef = useRef(draft), locked = useRef(false);
  const conflict = saveState === "conflict", disabled = conflict;

  const stale = useCallback(() => { locked.current = true; setSaveState("conflict"); }, []);
  /** Save every step whose answers differ from the server's copy, one at a time so each PATCH carries the version the last one returned. */
  const save = useCallback(async (): Promise<AutosaveResult> => {
    if (locked.current) return false;
    const skipped = new Set<EditableStep>();
    for (let round = 0; round < 8; round++) {
      const before = formFromDraft(draftRef.current), next = dirtySteps(formRef.current, before).find((candidate) => !skipped.has(candidate));
      if (!next) break;
      const payload = stepPayload(next, formRef.current);
      if (!payload.ok) { skipped.add(next); setAttempted((current) => ({ ...current, [next]: true })); continue; }
      setSaveState("saving"); setError("");
      const result = await request<DraftView>(endpoint, { method: "PATCH", body: { version: draftRef.current.version, step: next, data: payload.data } });
      if (!result.ok) {
        if (result.status === 409) stale(); else { setError(result.error); setSaveState("error"); }
        return result.status === 0 ? "retry" : false;
      }
      draftRef.current = result.data; setDraft(result.data);
      const merged = adoptServer(formRef.current, before, formFromDraft(result.data), next);
      formRef.current = merged; setForm(merged);
    }
    if (skipped.size) { setSaveState("invalid"); return false; }
    setSaveState("saved");
    return true;
  }, [endpoint, request, stale]);
  const { schedule, flush } = useAutosave(save, 800, !conflict);
  const set: SetStep = (_step, update, delay = 800) => {
    if (disabled) return;
    const next = update(formRef.current);
    formRef.current = next; setForm(next); setSaveState("dirty"); setError("");
    schedule(delay);
  };
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") void flush(); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [flush]);

  // Leaving the page saves first; only a save that cannot complete asks.
  const { destination, setDestination, leave } = useUnsavedChangesGuard((saveState !== "saved" && saveState !== "conflict") || coverBusy);
  useEffect(() => {
    if (!destination) return;
    let live = true;
    void flush().then((ok) => { if (!live) return; if (ok) leave(); else setConfirmLeave(true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destination]);

  // The cover saves on its own requests and moves the draft's version, so the next autosave must carry the new one.
  const cover = useEventCoverUrl(endpoint, draft.coverFileId);
  const coverChanged = ({ coverFileId, version }: CoverChange) => { const next = { ...draftRef.current, coverFileId, version }; draftRef.current = next; setDraft(next); };
  // Invitations are their own requests and do not move the draft's version; a person accepting elsewhere shows up when the page is visible again.
  const setInvitations = useCallback((invitations: InvitationView[]) => { const next = { ...draftRef.current, invitations }; draftRef.current = next; setDraft(next); }, []);
  useEffect(() => {
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const result = await request<DraftView>(endpoint, { method: "GET" });
      if (result.ok) { const next = { ...draftRef.current, invitations: result.data.invitations, assignments: result.data.assignments }; draftRef.current = next; setDraft(next); }
    };
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [endpoint, request]);
  const issues = useMemo(() => issuesOf(form, draft), [form, draft]);
  const problemsOf = (step: Section): Record<string, string> => {
    if (!isEditable(step as WizardStep) || !attempted[step as EditableStep]) return {};
    const payload = stepPayload(step as EditableStep, form);
    return payload.ok ? {} : payload.problems;
  };
  const tried = (step: Section) => { if (isEditable(step as WizardStep)) setAttempted((state) => (state[step as EditableStep] ? state : { ...state, [step]: true })); };
  /** Closing a drawer shows what is wrong in it on its row, and saves. */
  function close() { if (open) tried(open); setOpen(null); void flush(); }

  /** Finish: save, then ask the server to create the campaign once. A second press, a retry or another tab ends at the same campaign. */
  async function finish() {
    setError(""); setServerIssues([]); setPressed(true); setAttempted({ type: true, basics: true, place: true, leaders: true, tools: true, budget: true, connect: true });
    if (disabled || !await flush()) return;
    if (issuesOf(formRef.current, draftRef.current).length) return;
    setFinishing(true);
    const offered = startersFor(formRef.current.type, formRef.current.leaders.departments), left = unticked(offered, skipped, draftRef.current.taskRoom);
    const result = await request<{ campaignId: string }>(`${endpoint}/finish`, { method: "POST", body: { version: draftRef.current.version,
      starters: offered.map((item) => item.key).filter((key) => !left.includes(key)) } });
    if (result.ok) {
      locked.current = true;
      // Started from a person: go back to them, with this project chosen.
      const person = localStorage.getItem(draftPersonKey(initial.id));
      localStorage.removeItem(draftPersonKey(initial.id));
      router.push(person ? `/workspaces/${tenantId}/crm/people/${encodeURIComponent(person)}?add=${result.data.campaignId}` : `/workspaces/${tenantId}/campaigns/${result.data.campaignId}`); return;
    }
    setFinishing(false);
    if (result.status === 409) { stale(); return; }
    if (result.status === 400 && typeof result.details?.issues === "string") {
      setServerIssues(result.details.issues.split(",").map((entry) => { const [step, code] = entry.split(":"); return { step, code } as Issue; })); return;
    }
    setError(result.error);
  }
  async function discard() {
    const result = await request(`${endpoint}/discard`, { method: "POST", body: { version: draftRef.current.version } });
    if (!result.ok) { if (result.status !== 409) return result.error; stale(); setDiscarding(false); return; }
    locked.current = true; location.assign(listHref);
  }

  const starters = startersFor(form.type, form.leaders.departments), ticked = starters.length - unticked(starters, skipped, draft.taskRoom).length;
  const tools = form.tools.modules.filter((key) => key !== "ai_copilot").length;
  const connected = outreachKeys.filter((key) => form.connect[key]).length;
  const money = (text: string) => { const parsed = parseMoney(text, form.budget.currency); return parsed.ok && parsed.minor !== null ? formatCurrency(parsed.minor / 10 ** currencyDigits(form.budget.currency), form.budget.currency, locale) : null; };
  const day = (value: string) => format.dateTime(new Date(`${value}T00:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" });
  const { startDate, endDate, cityRegion, country } = form.place;
  const where = [cityRegion.trim() || country.trim(), startDate && endDate ? `${day(startDate)} – ${day(endDate)}` : startDate ? day(startDate) : ""].filter(Boolean).join(", ");
  const about = (form.basics.description.trim() || form.basics.mission.trim()).split("\n")[0];
  const nameProblem = attempted.basics && !form.basics.name.trim();
  const blocking = pressed ? (issues.length ? issues : serverIssues) : serverIssues;
  const bad = (step: Section) => Object.keys(problemsOf(step)).length > 0 || blocking.some((issue) => issue.step === step);
  const rowTitle: Record<Section, string> = { type: tp("type"), basics: tp("about"), place: tp("whereWhen"), leaders: tp("team"), tools: tp("tools"), starters: tp("starters"), budget: tp("budget"), connect: tp("fundraising"), cover: tp("cover") };
  const drawer = (section: Section) => section === "type" ? <TypeStep form={form} set={set} disabled={disabled} problems={problemsOf("type")} />
    : section === "basics" ? <BasicsStep form={form} set={set} disabled={disabled} problems={problemsOf("basics")} />
    : section === "place" ? <PlaceStep form={form} set={set} disabled={disabled} problems={problemsOf("place")} />
    : section === "leaders" ? <TeamsStep form={form} set={set} disabled={disabled} draft={draft} people={people} endpoint={endpoint} saveNow={flush} onInvitations={setInvitations} />
    : section === "tools" ? <ToolsStep form={form} set={set} disabled={disabled} type={form.type} />
    : section === "starters" ? <StarterList form={form} draft={draft} skipped={skipped} onSkipped={setSkipped} />
    : section === "budget" ? <BudgetStep part="budget" form={form} set={set} disabled={disabled} problems={problemsOf("budget")} onEdit={(id) => setOpen(sectionOf(id))} />
    : section === "connect" ? <div className="space-y-6"><BudgetStep part="fundraising" form={form} set={set} disabled={disabled} problems={problemsOf("budget")} onEdit={(id) => setOpen(sectionOf(id))} />
      <ConnectStep form={form} set={set} disabled={disabled} onEdit={(id) => setOpen(sectionOf(id))} /></div>
    : <EventCoverPicker endpoint={endpoint} saved coverFileId={draft.coverFileId} version={draft.version} url={cover.url} onUrlFailed={cover.failed} onChange={coverChanged}
      onBusyChange={setCoverBusy} disabled={disabled || saveState === "saving" || saveState === "dirty"} namespace="CampaignWizard.cover" />;
  const discardTrigger = () => setDiscarding(true);
  const card = "gap-0 overflow-hidden p-0";
  // The name is on the page itself; every other part is in a row's drawer.
  const goTo = (issue: Issue) => { if (issue.code === "NAME_REQUIRED") document.getElementById("project-name")?.focus(); else setOpen(sectionOf(issue.step)); };

  return <div style={accentVars("primary")} data-campaign-accent="primary" className="mx-auto flex w-full min-w-0 max-w-xl flex-col gap-3.5 pb-28 lg:pb-6" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="" data-project-page="">
    <div className="contents lg:hidden"><BuilderHeader title={t("newTitle")} savedNote="" status={<SaveStatus state={saveState} />} backHref={listHref}
      menu={<DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={tp("more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem asChild className="min-h-11"><Link href={listHref}>{t("drafts")}</Link></DropdownMenuItem>
          {canDiscard && <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={discardTrigger}>{t("discard")}</DropdownMenuItem>}
        </DropdownMenuContent></DropdownMenu>} /></div>
    <header className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <div className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{t("newTitle")}</h1><p className="text-sm text-muted-foreground"><SaveStatus state={saveState} /></p></div>
      <div className="flex gap-2"><Button asChild variant="outline" data-round="" className="min-h-11 rounded-full px-5"><Link href={listHref}>{t("drafts")}</Link></Button>
        {canDiscard && <Button type="button" variant="ghost" data-round="" className="min-h-11 rounded-full px-5 text-destructive" onClick={discardTrigger}>{t("discard")}</Button>}</div>
    </header>
    {conflict && <Alert variant="destructive" role="alert"><AlertTitle>{t("conflictTitle")}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-3">{t("conflictBody")}<Button variant="outline" className="min-h-11" onClick={() => location.reload()}>{t("reload")}</Button></AlertDescription></Alert>}
    {error && !conflict && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}
      {saveState === "error" && <Button variant="outline" className="min-h-11" onClick={() => void flush()}>{t("retry")}</Button>}</AlertDescription></Alert>}

    <Card className={card}>
      <div className="relative h-36">
        {cover.url
          // A signed address from the ministry's own storage; next/image cannot optimise it.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={cover.url} alt={t("cover.alt")} onError={cover.failed} className="size-full object-cover" />
          : form.type && <CampaignTypeArt type={form.type} variant="cover" className="size-full" />}
        <Button type="button" variant="secondary" data-round="" className="absolute end-3 bottom-3 min-h-11 rounded-xl bg-card/90" onClick={() => setOpen("cover")} data-project-cover=""><Camera aria-hidden="true" />{tp("change")}</Button>
      </div>
      <div className="px-4 py-3">
        <Input id="project-name" aria-label={t("basics.name")} placeholder={t("basics.name")} value={form.basics.name} maxLength={200} required disabled={disabled} aria-invalid={nameProblem || undefined} aria-describedby={nameProblem ? "campaign-name-problem" : undefined}
          onChange={(event) => set("basics", (current) => ({ ...current, basics: { ...current.basics, name: event.target.value } }))} onBlur={() => tried("basics")}
          className="h-12 border-0 bg-transparent px-1 text-xl font-bold shadow-none dark:bg-transparent md:text-xl" />
        {nameProblem && <p id="campaign-name-problem" role="alert" className="px-1 text-sm text-destructive">{t("problems.REQUIRED")}</p>}
      </div>
    </Card>

    <Card className={card}><ul>
      <Row id="type" icon={Flag} tone="blue" label={rowTitle.type} detail={form.type ? t(`types.${form.type}.label`) : tp("add")} problem={bad("type")} onOpen={setOpen} />
      <Row id="basics" icon={Type} tone="violet" label={rowTitle.basics} detail={about || tp("add")} problem={blocking.some((issue) => issue.step === "basics")} onOpen={setOpen} />
      <Row id="place" icon={MapPin} tone="rose" label={rowTitle.place} detail={where || tp("add")} problem={bad("place")} onOpen={setOpen} />
    </ul></Card>
    <Card className={card}><ul>
      <Row id="leaders" icon={Users} tone="green" label={rowTitle.leaders} value={form.leaders.departments.length ? tp("departments", { count: form.leaders.departments.length }) : tp("add")} problem={bad("leaders")} onOpen={setOpen} />
      <Row id="tools" icon={Wrench} tone="slate" label={rowTitle.tools} value={tools ? String(tools) : tp("add")} problem={bad("tools")} onOpen={setOpen} />
      {starters.length > 0 && <Row id="starters" icon={ListChecks} tone="orange" label={rowTitle.starters} value={String(ticked)} onOpen={setOpen} />}
      <Row id="budget" icon={Banknote} tone="teal" label={rowTitle.budget} value={money(form.budget.estimated) ?? tp("add")} problem={bad("budget")} onOpen={setOpen} />
      <Row id="connect" icon={HandCoins} tone="fuchsia" label={rowTitle.connect} value={form.budget.fundraisingEnabled || connected ? tp("on") : tp("add")} problem={bad("connect")} onOpen={setOpen} />
    </ul></Card>

    {blocking.length > 0 && <Alert variant="destructive" role="alert"><CircleAlert aria-hidden="true" /><AlertTitle>{t("review.blockedTitle")}</AlertTitle>
      <AlertDescription><ul className="space-y-1">{blocking.map((issue) => <li key={`${issue.step}-${issue.code}`} className="flex flex-wrap items-center gap-2">
        <span>{t(`issues.${issue.code}`)}</span>
        <Button type="button" variant="link" className="h-auto min-h-11 p-0" onClick={() => goTo(issue)}>{t("review.goTo", { step: issue.code === "NAME_REQUIRED" ? t("basics.name") : rowTitle[sectionOf(issue.step)] })}</Button></li>)}</ul></AlertDescription></Alert>}
    <Button type="button" className={cn(builderMainButton, "bg-[var(--hv-blue)] text-[var(--hv-tile-fg)] hover:bg-[var(--hv-blue)] hover:opacity-90")} disabled={disabled || finishing || coverBusy} onClick={() => void finish()} data-project-create="">
      {finishing && <Spinner decorative size="sm" />}{finishing ? t("review.finishing") : tp("create")}</Button>

    <PhoneSheet open={open !== null} onOpenChange={(value) => { if (!value) close(); }}>
      {open && <PhoneSheetContent fit title={rowTitle[open]} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-project-drawer={open}>
        {/* The step grids are made for a wide page; in a drawer they are one column. */}
        <div className={cn("flex flex-col gap-4 [&_.grid]:!grid-cols-1", builderFields)} onBlurCapture={() => tried(open)}>
          {drawer(open)}
          <Button type="button" variant="secondary" data-round="" className="min-h-12 shrink-0 rounded-full font-semibold" onClick={close}>{tp("done")}</Button>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <ConfirmDialog tone="destructive" open={discarding} onOpenChange={setDiscarding} title={t("discardTitle")} description={t("discardBody")} cancelLabel={t("discardCancel")} confirmLabel={t("discardConfirm")} onConfirm={discard} />
    <ConfirmDialog tone="neutral" open={confirmLeave && destination !== null} onOpenChange={(value) => { if (!value) { setConfirmLeave(false); setDestination(null); } }}
      title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("leaveStay")} confirmLabel={t("leaveGo")} onConfirm={leave} />
  </div>;
}
