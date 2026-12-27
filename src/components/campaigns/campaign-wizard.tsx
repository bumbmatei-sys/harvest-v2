"use client";
import { SignInAgainLine } from "@/components/sign-in-again";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Banknote, Camera, ChevronRight, CircleAlert, Ellipsis, Flag, Heart, ListChecks, MapPin, Type, Users, Wrench, type LucideIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { drawerCard, insetLine, projectButton } from "@/components/campaigns/drawer-ui";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { accentVars } from "@/components/accent-icon";
import { Spinner } from "@/components/ui/spinner";
import { builderFields, BuilderHeader } from "@/components/builder/builder-phone";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { EventCoverPicker, type CoverChange } from "@/components/events/event-cover-picker";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { TypePicture } from "@/components/campaigns/type-picture";
import { BasicsStep, PlaceStep, TypeStep, type SetStep } from "@/components/campaigns/wizard-steps";
import { TeamsStep, useShownName, type WizardPerson } from "@/components/campaigns/teams-step";
import { ToolsStep } from "@/components/campaigns/tools-step";
import { BudgetStep } from "@/components/campaigns/budget-step";
import { GivingStep } from "@/components/campaigns/connect-step";
import { StarterList } from "@/components/campaigns/starter-list";
import { startersFor, unticked } from "@/lib/campaign-starters";
import { draftPersonKey } from "@/lib/serving-teams";
import { useAutosave, type AutosaveResult } from "@/hooks/use-autosave";
import { useRequest } from "@/hooks/use-request";
import { useStepParam } from "@/hooks/use-step-param";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { listedModuleKeys, type Issue, type WizardStep } from "@/lib/campaign-wizard";
import { adoptServer, currencyDigits, dirtySteps, editableSteps, formFromDraft, isEditable, issuesOf, outreachKeys, parseMoney, stepPayload, type DraftView, type EditableStep, type InvitationView } from "@/lib/campaign-wizard-form";
import type { PhoneTone } from "@/lib/phone-apps";
import { formatCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";

/** What a row of the page opens. "starters" and "cover" are not saved steps. */
type Section = Exclude<WizardStep, "review"> | "starters" | "cover";
const sectionOf = (step: string): Section => step === "review" ? "starters" : step as Section;
/** The parts `?step=` can open. */
const linkable = ["type", "basics", "place", "leaders", "tools", "starters", "budget", "connect"] as const;

type SaveState = "saved" | "saving" | "dirty" | "error" | "invalid" | "conflict";

/** The save state under the title: a polite live region, so "Saved" is announced without moving focus. */
function SaveStatus({ state }: { state: SaveState }) {
  const t = useTranslations("CampaignWizard");
  const Icon = state === "saved" || state === "saving" ? null : CircleAlert;
  return <span role="status" aria-live="polite" data-save-state={state} className="inline-flex min-h-5 items-center gap-1.5">
    {state === "saving" ? <Spinner decorative size="sm" /> : Icon && <Icon className="size-3.5" aria-hidden="true" />}{state === "saved" ? t("page.draftSaved") : t(`save.${state === "dirty" ? "unsaved" : state}`)}</span>;
}

/** One row of the page: its tile, name, what is in it (under the name or at the end), and a chevron. `wide` and `wideValue` are what a computer shows instead. */
function Row({ id, icon, tone, label, detail, wide, value, wideValue, problem, onOpen }: { id: Section; icon: LucideIcon; tone: PhoneTone; label: string; detail?: string; wide?: string; value?: string; wideValue?: string; problem?: boolean; onOpen: (id: Section) => void }) {
  const t = useTranslations("CampaignWizard.page");
  return <li className={insetLine}>
    <button type="button" onClick={() => onOpen(id)} data-project-row={id} className="flex min-h-14 w-full min-w-0 items-center gap-3.5 px-3.5 py-1.5 text-start outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:min-h-16">
      <AppTile app={{ icon, tone }} className="size-[42px] rounded-xl" />
      <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold">{label}</span>
        {problem ? <span className="block truncate text-sm text-destructive">{t("needsAttention")}</span>
          : <>{detail && <span className={cn("block truncate text-sm text-muted-foreground", wide && "lg:hidden")}>{detail}</span>}
            {wide && <span className="block truncate text-sm text-muted-foreground max-lg:hidden">{wide}</span>}</>}</span>
      {value && <span className={cn("shrink-0 text-sm text-muted-foreground", wideValue !== undefined && "lg:hidden")}>{value}</span>}
      {wideValue !== undefined && <span className="shrink-0 text-sm text-muted-foreground max-lg:hidden">{wideValue}</span>}
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </button></li>;
}

export function CampaignWizard({ tenantId, initial, canDiscard, listHref, people }: { tenantId: string; initial: DraftView; canDiscard: boolean; listHref: string; people: WizardPerson[] }) {
  const t = useTranslations("CampaignWizard"), tp = useTranslations("CampaignWizard.page"), tb = useTranslations("CampaignWizard.budget"), common = useTranslations("ComponentsAppShell"), format = useFormatter(), locale = useLocale(), request = useRequest(), router = useRouter(), shownName = useShownName();
  const endpoint = `/api/workspaces/${tenantId}/campaigns/drafts/${initial.id}`;
  const [draft, setDraft] = useState(initial), [form, setForm] = useState(() => formFromDraft(initial));
  const [open, setOpen] = useState<Section | null>(null), [pressed, setPressed] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved"), [error, setError] = useState(""), [attempted, setAttempted] = useState<Partial<Record<EditableStep, boolean>>>({});
  const [skipped, setSkipped] = useState<string[]>([]);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]), [finishing, setFinishing] = useState(false), [discarding, setDiscarding] = useState(false), [coverBusy, setCoverBusy] = useState(false), [confirmLeave, setConfirmLeave] = useState(false);
  const formRef = useRef(form), draftRef = useRef(draft), locked = useRef(false);
  useStepParam({ steps: linkable.map((id) => ({ id })), current: open && open !== "cover" ? open : "", onStep: (id) => setOpen(id as Section), focus: () => {} });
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
  function close() { if (open) { tried(open); if (open === "connect") tried("budget"); } setOpen(null); void flush(); }

  /** Finish: save, then ask the server to create the campaign once. A second press, a retry or another tab ends at the same campaign. */
  async function finish() {
    setError(""); setServerIssues([]); setPressed(true); setAttempted({ type: true, basics: true, place: true, leaders: true, tools: true, budget: true, connect: true });
    // A value that cannot be saved (a goal typed as "12,5") is listed with the rest, at the part that holds it.
    if (disabled || !await flush() || issuesOf(formRef.current, draftRef.current).length) { window.scrollTo({ top: 0 }); return; }
    setFinishing(true);
    const offered = startersFor(formRef.current.type, formRef.current.leaders.departments), left = unticked(offered, skipped, draftRef.current.taskRoom);
    const result = await request<{ campaignId: string }>(`${endpoint}/finish`, { method: "POST", body: { version: draftRef.current.version,
      starters: offered.map((item) => item.key).filter((key) => !left.includes(key)) } });
    if (result.ok) {
      locked.current = true;
      // Started from a person: go back to them, with this project chosen.
      const person = localStorage.getItem(draftPersonKey(initial.id));
      localStorage.removeItem(draftPersonKey(initial.id));
      router.replace(person ? `/workspaces/${tenantId}/crm/people/${encodeURIComponent(person)}?add=${result.data.campaignId}` : `/workspaces/${tenantId}/campaigns/${result.data.campaignId}`); return;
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
  const tools = listedModuleKeys.filter((key) => form.tools.modules.includes(key));
  const toolNames = tools.slice(0, 3).map((key, index) => { const name = t(`modules.${key}`); return index ? name.toLocaleLowerCase(locale) : name; }).join(", ");
  const connected = outreachKeys.filter((key) => form.connect[key]).length;
  const leaders = form.leaders.departments.map((department) => draft.invitations.find((row) => row.department === department && row.role === "leader" && (row.state === "pending" || row.state === "accepted")));
  const named = [...new Set(leaders.flatMap((row) => row ? [shownName(row.label)] : []))].join(", "), toChoose = leaders.filter((row) => !row).length;
  const teamLine = named && toChoose ? tp("teamAndMore", { names: named, count: toChoose }) : named || (toChoose ? tp("teamToChoose", { count: toChoose }) : "");
  const money = (text: string) => { const parsed = parseMoney(text, form.budget.currency); if (!parsed.ok || parsed.minor === null) return null;
    const value = parsed.minor / 10 ** currencyDigits(form.budget.currency);
    return Number.isInteger(value) ? new Intl.NumberFormat(locale, { style: "currency", currency: form.budget.currency, maximumFractionDigits: 0 }).format(value) : formatCurrency(value, form.budget.currency, locale); };
  const { startDate, endDate, cityRegion, country, structure } = form.place;
  // Two single days, not a range format: the server's and the browser's range spacing differ.
  const day = (value: string) => format.dateTime(new Date(`${value}T00:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" });
  const where = [structure === "online_hybrid" ? t("place.segments.online_hybrid") : cityRegion.trim() || country.trim(), startDate && endDate && endDate !== startDate ? `${day(startDate)} – ${day(endDate)}` : startDate ? day(startDate) : ""].filter(Boolean).join(", ");
  const about = (form.basics.mission.trim() || form.basics.description.trim()).split("\n")[0];
  const typeName = form.type === "custom_project" ? t("somethingElse") : form.type ? t(`types.${form.type}.label`) : "";
  const nameProblem = attempted.basics && !form.basics.name.trim();
  const rowTitle: Record<Section, string> = { type: tp("type"), basics: tp("about"), place: tp("whereWhen"), leaders: tp("team"), tools: tp("tools"), starters: tp("starters"), budget: tp("budget"), connect: tp("fundraising"), cover: tp("cover") };
  // What stops the project being created: what is missing, each as the part that holds it, and after a press each value that cannot be saved, said
  // as what is wrong with it.
  const blocking = pressed ? (issues.length ? issues : serverIssues) : serverIssues;
  const missing = [...new Set<Section | "name">(blocking.map((issue) => issue.code === "NAME_REQUIRED" ? "name" as const : sectionOf(issue.step)))];
  const amount = tb("amountProblem", { digits: currencyDigits(form.budget.currency) });
  const wrong: { part: Section; field: string; problem: string }[] = !pressed ? [] : editableSteps.flatMap((step) => {
    const payload = stepPayload(step, form);
    if (payload.ok || step === "type" || step === "basics") return [];
    if (step === "budget") return [...(payload.problems.estimated || payload.problems.currency ? [{ part: "budget" as const, field: tp("budget"), problem: amount }] : []),
      ...(payload.problems.goal ? [{ part: "connect" as const, field: tb("goal"), problem: amount }] : [])];
    const [field, code] = Object.entries(payload.problems)[0]!;
    return [{ part: step as Section, field: field === "endDate" ? t("place.endDate") : rowTitle[step as Section], problem: t(`problems.${code as "INVALID"}`) }];
  });
  const parts = [...new Set<Section | "name">([...missing, ...wrong.map((entry) => entry.part)])];
  const bad = (part: Section) => parts.includes(part) || Object.keys(part === "connect" ? {} : problemsOf(part)).length > 0;
  const moneyProblems = problemsOf("budget"), badMoney = { budget: Boolean(moneyProblems.estimated || moneyProblems.currency), connect: Boolean(moneyProblems.goal) };
  // The name is on the page itself; every other part is in a row's drawer.
  const goTo = (part: Section | "name") => { if (part === "name") document.getElementById("project-name")?.focus(); else setOpen(part); };
  const drawer = (section: Section) => section === "type" ? <TypeStep form={form} set={set} disabled={disabled} problems={problemsOf("type")} />
    : section === "basics" ? <BasicsStep form={form} set={set} disabled={disabled} problems={problemsOf("basics")} />
    : section === "place" ? <PlaceStep form={form} set={set} disabled={disabled} problems={problemsOf("place")} />
    : section === "leaders" ? <TeamsStep form={form} set={set} disabled={disabled} draft={draft} people={people} endpoint={endpoint} saveNow={flush} onInvitations={setInvitations} />
    : section === "tools" ? <ToolsStep form={form} set={set} disabled={disabled} type={form.type} />
    : section === "starters" ? <StarterList form={form} draft={draft} skipped={skipped} onSkipped={setSkipped} />
    : section === "budget" ? <BudgetStep form={form} set={set} disabled={disabled} problems={moneyProblems} />
    : section === "connect" ? <GivingStep form={form} set={set} disabled={disabled} problems={moneyProblems} />
    : <EventCoverPicker endpoint={endpoint} saved coverFileId={draft.coverFileId} version={draft.version} url={cover.url} onUrlFailed={cover.failed} onChange={coverChanged}
      onBusyChange={setCoverBusy} disabled={disabled || saveState === "saving" || saveState === "dirty"} namespace="CampaignWizard.cover" />;
  const menu = (trigger: React.ReactElement) => <DropdownMenu><DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-48">
      <DropdownMenuItem asChild className="min-h-11"><Link href={listHref}>{t("drafts")}</Link></DropdownMenuItem>
      {canDiscard && <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => setDiscarding(true)}>{t("discard")}</DropdownMenuItem>}
    </DropdownMenuContent></DropdownMenu>;
  const more = <PhoneRoundButton label={tp("more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  // A picture still uploading keeps its drawer open (its own Cancel stops it), so the page is never left waiting for a picker that is gone.
  const holding = open === "cover" && coverBusy;

  return <div style={accentVars("primary")} data-campaign-accent="primary" className="mx-auto flex w-full min-w-0 max-w-[640px] flex-col gap-3.5 pb-28 lg:grid lg:max-w-5xl lg:grid-cols-2 lg:items-start lg:gap-x-6 lg:gap-y-5 lg:pb-6" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="" data-project-page="">
    <div className="contents lg:hidden"><BuilderHeader title={t("newTitle")} savedNote="" status={<SaveStatus state={saveState} />} backHref={listHref} menu={menu(more)} /></div>
    <header className="flex min-w-0 items-center gap-4 max-lg:hidden">
      <PhoneRoundButton asChild label={common("phoneBack")}><Link href={listHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Link></PhoneRoundButton>
      <div className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{t("newTitle")}</h1><p className="text-sm text-muted-foreground"><SaveStatus state={saveState} /></p></div>
    </header>
    {/* One button: at the bottom of a phone or tablet screen, in the header on a computer. */}
    <div className="fixed inset-x-0 bottom-0 z-20 bg-[linear-gradient(transparent,var(--background)_34%)] px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] lg:static lg:col-start-2 lg:row-start-1 lg:flex lg:items-center lg:justify-end lg:gap-3 lg:self-center lg:bg-none lg:p-0" data-project-actions="">
      <span className="max-lg:hidden">{menu(more)}</span>
      <Button type="button" data-round="" className={cn(projectButton, "mx-auto max-w-[608px] max-lg:flex lg:mx-0 lg:w-auto lg:px-7")} disabled={disabled || finishing || coverBusy} onClick={() => void finish()} data-project-create="">
        {finishing && <Spinner decorative size="sm" />}{finishing ? t("review.finishing") : tp("create")}</Button>
    </div>
    {(conflict || (error && !conflict) || parts.length > 0) && <div className="flex flex-col gap-3 lg:col-span-2">
      {conflict && <Alert variant="destructive" role="alert"><AlertTitle>{t("conflictTitle")}</AlertTitle>
        <AlertDescription className="flex flex-wrap items-center gap-3">{t("conflictBody")}<Button variant="outline" className="min-h-11" onClick={() => location.reload()}>{t("reload")}</Button></AlertDescription></Alert>}
      <SignInAgainLine>{error && !conflict && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}
        {saveState === "error" && <Button variant="outline" className="min-h-11" onClick={() => void flush()}>{t("retry")}</Button>}</AlertDescription></Alert>}</SignInAgainLine>
      {parts.length > 0 && <Alert variant="destructive" role="alert" data-project-blocked=""><CircleAlert aria-hidden="true" />
        {missing.length > 0 && <AlertTitle>{t("review.blockedTitle")}</AlertTitle>}
        <AlertDescription>
          {missing.length > 0 && <ul className="flex flex-wrap gap-x-4">{missing.map((part) => <li key={part}>
            <Button type="button" variant="link" data-round="" className="h-auto min-h-11 p-0 underline" onClick={() => goTo(part)}>{part === "name" ? t("basics.name") : rowTitle[part]}</Button></li>)}</ul>}
          {wrong.map((entry) => <p key={entry.field} className="flex flex-wrap items-center gap-x-3" data-project-wrong="">{tp("wrongValue", { field: entry.field, problem: entry.problem })}
            <Button type="button" variant="link" data-round="" className="h-auto min-h-11 p-0 underline" onClick={() => goTo(entry.part)}>{rowTitle[entry.part]}</Button></p>)}
        </AlertDescription></Alert>}
    </div>}

    <div className={cn(drawerCard, "shrink-0")} data-project-card="">
      <div className="relative h-[7.625rem] lg:h-90">
        {cover.url
          // A signed address from the ministry's own storage; next/image cannot optimise it.
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={cover.url} alt={t("cover.alt")} onError={cover.failed} className="size-full object-cover" />
          : form.type && <TypePicture type={form.type} className="size-full" />}
        <Button type="button" variant="secondary" data-round="" className="absolute end-3 bottom-3 min-h-11 rounded-full bg-card px-4 font-semibold shadow-soft hover:bg-card" onClick={() => setOpen("cover")} data-project-cover=""><Camera aria-hidden="true" />{tp("change")}</Button>
      </div>
      <div className="px-3.5 py-2.5">
        <Input id="project-name" aria-label={t("basics.name")} placeholder={t("basics.name")} value={form.basics.name} maxLength={200} required disabled={disabled} aria-invalid={nameProblem || undefined} aria-describedby={nameProblem ? "campaign-name-problem" : undefined}
          onChange={(event) => set("basics", (current) => ({ ...current, basics: { ...current.basics, name: event.target.value } }))} onBlur={() => tried("basics")}
          className="h-12 border-0 !bg-transparent px-1 !text-[23px] font-bold tracking-tight shadow-none" />
        {nameProblem && <p id="campaign-name-problem" role="alert" className="px-1 text-sm text-destructive">{t("problems.REQUIRED")}</p>}
      </div>
    </div>

    <div className="flex flex-col gap-3 lg:col-start-2">
      <ul className={drawerCard}>
        <Row id="type" icon={Flag} tone="blue" label={rowTitle.type} detail={typeName || tp("add")} problem={bad("type")} onOpen={setOpen} />
        <Row id="basics" icon={Type} tone="violet" label={rowTitle.basics} detail={about || tp("add")} problem={parts.includes("basics")} onOpen={setOpen} />
        <Row id="place" icon={MapPin} tone="rose" label={rowTitle.place} detail={where || tp("add")} problem={bad("place")} onOpen={setOpen} />
      </ul>
      <ul className={drawerCard}>
        <Row id="leaders" icon={Users} tone="green" label={rowTitle.leaders} value={form.leaders.departments.length ? tp("departments", { count: form.leaders.departments.length }) : tp("add")}
          wide={teamLine} wideValue={form.leaders.departments.length ? String(form.leaders.departments.length) : tp("add")} problem={bad("leaders")} onOpen={setOpen} />
        <Row id="tools" icon={Wrench} tone="slate" label={rowTitle.tools} wide={tools.length > 3 ? tp("toolsLine", { names: toolNames }) : toolNames} value={tools.length ? String(tools.length) : tp("add")} problem={bad("tools")} onOpen={setOpen} />
        {starters.length > 0 && <Row id="starters" icon={ListChecks} tone="orange" label={rowTitle.starters} wide={tp("startersLine")} value={String(ticked)} onOpen={setOpen} />}
        <Row id="budget" icon={Banknote} tone="teal" label={rowTitle.budget} wide={tp("budgetLine")} value={money(form.budget.estimated) ?? tp("add")} problem={parts.includes("budget") || badMoney.budget} onOpen={setOpen} />
        <Row id="connect" icon={Heart} tone="fuchsia" label={rowTitle.connect} wide={tp("givingLine")} value={form.budget.fundraisingEnabled || connected ? tp("on") : tp("add")} problem={parts.includes("connect") || badMoney.connect} onOpen={setOpen} />
      </ul>
    </div>

    <PhoneSheet open={open !== null} onOpenChange={(value) => { if (!value && !holding) close(); }}>
      {open && <PhoneSheetContent fit title={rowTitle[open]} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-project-drawer={open}>
        <div className={cn("flex shrink-0 flex-col gap-4 pt-1", builderFields)} onBlurCapture={() => tried(open)}>
          {drawer(open)}
          {blocking.filter((issue) => sectionOf(issue.step) === open && issue.code !== "NAME_REQUIRED").map((issue) => <p key={issue.code} role="alert" className="px-1 text-sm text-destructive">{t(`issues.${issue.code}`)}</p>)}
          <Button type="button" data-round="" className={projectButton} disabled={holding} onClick={close} data-project-done="" data-accent-action="">
            {open !== "starters" ? tp("done") : ticked ? tp("useTasks", { count: ticked }) : tp("noTasks")}</Button>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
    <ConfirmDialog tone="destructive" open={discarding} onOpenChange={setDiscarding} title={t("discardTitle")} description={t("discardBody")} cancelLabel={t("discardCancel")} confirmLabel={t("discardConfirm")} onConfirm={discard} />
    <ConfirmDialog tone="neutral" open={confirmLeave && destination !== null} onOpenChange={(value) => { if (!value) { setConfirmLeave(false); setDestination(null); } }}
      title={t("leaveTitle")} description={t("leaveBody")} cancelLabel={t("leaveStay")} confirmLabel={t("leaveGo")} onConfirm={leave} />
  </div>;
}
