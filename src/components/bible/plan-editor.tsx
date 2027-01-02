/**
 * Harvest-owned composition, no kit code of its own: the shell header slot, PhoneSheet, PhoneMoreSheet, the shared form fields, the Bible's own book and
 * chapter picker, AlertDialog and ConfirmDialog. Phones edit a day in a sheet; from 1024px the days are on the left and the open day on the right.
 * Notes: docs/ui-sources.md.
 */
"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronRight, Copy, Plus, Trash2, Undo2, X } from "lucide-react";
import { BookPicker } from "@/components/bible/book-picker";
import { planStatusKey } from "@/components/bible/plan-admin-list";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EventCoverPicker } from "@/components/events/event-cover-picker";
import { PhoneMoreSheet, type PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { BibleClientProvider } from "@/lib/bible/client";
import { formatReference } from "@/lib/bible/reference";
import { PLAN_TOPICS, type ReadingPlanContent } from "@/lib/reading-plan";

type Passage = { book: string; chapter: number; verse?: number; endVerse?: number };
/** `local` tells a day not saved yet apart from the others until the server has given it an id; it is never sent. */
type Day = ReadingPlanContent["days"][number] & { local?: string };
type Content = Omit<ReadingPlanContent, "days"> & { days: Day[] };
type Status = keyof typeof planStatusKey;
type Plan = { id: string; status: Status; version: number; reviewReason: string | null; draft: Content; published: Content | null; followers: number | null };
type Saved = Omit<Plan, "followers">;

const tone = { draft: "neutral", submitted: "info", approved: "success", rejected: "warning", suspended: "danger" } as const;
const validVerses = ({ verse, endVerse }: Passage) => (verse === undefined || (verse >= 1 && verse <= 200)) && (endVerse === undefined || (verse !== undefined && endVerse >= verse && endVerse <= 200));
/** A plan written before covers and topics has neither. */
const complete = (draft: Content | undefined): Content => ({ cover: null, topics: [], title: "", description: "", days: [{ passages: [] }], ...draft });
/** The devotional as the form shows it: an older day's short note is its text. */
const devotionalOf = (day: Day) => ({ title: day.devotional?.title ?? "", text: day.devotional?.text ?? day.note ?? "" });
const withDevotional = (day: Day, next: { title: string; text: string }): Day => ({ ...(day.id ? { id: day.id } : {}), ...(day.local ? { local: day.local } : {}), passages: day.passages, ...(next.title || next.text ? { devotional: next } : {}) });
const keyOf = (day: Day) => day.id ?? day.local ?? "";
const sendable = (content: Content): ReadingPlanContent => ({ ...content, days: content.days.map((day) => { const rest = { ...day }; delete rest.local; return rest; }) });
/** The days of what is on screen take the ids the server gave them in a save; everything typed since stays. */
const withSavedIds = (current: Content, sent: Content, saved: Content): Content => {
  const ids = new Map(sent.days.map((day, index) => [keyOf(day), saved.days[index]?.id]));
  return { ...current, days: current.days.map((day) => { const id = ids.get(keyOf(day)); return id ? { ...day, id } : day; }) };
};
const number = (value: string) => value === "" ? undefined : Math.trunc(Number(value));

export function PlanEditor({ tenantId, initial }: { tenantId: string; initial: Plan | null }) {
  const t = useTranslations("ReadingPlanEditor"), names = useTranslations("ReadingPlans"), request = useRequest(), router = useRouter();
  const list = `/workspaces/${tenantId}/reading-plans`, api = `/api/workspaces/${tenantId}/reading-plans`;
  const [plan, setPlan] = useState<Saved | null>(initial), [content, setContent] = useState<Content>(() => complete(initial?.draft));
  // What is on screen and what is stored, readable after an await.
  const latest = useRef(content), planRef = useRef<Saved | null>(initial);
  const put = (next: Content) => { latest.current = next; setContent(next); };
  const keep = (next: Saved) => { planRef.current = next; setPlan(next); };
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [open, setOpen] = useState<number | null>(null), [picking, setPicking] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false), [coverBusy, setCoverBusy] = useState(false);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy || coverBusy);
  const wide = useMediaQuery("(min-width: 1024px)");
  // Exact from five; null is "a few", and 0 is none.
  const followers = initial ? initial.followers : 0, followed = followers !== 0;
  const losing = followers === null ? t("deleteFewFollowers") : t("deleteFollowers", { count: followers });
  const [cover, setCover] = useState<{ file: string; url: string } | null>(null);
  const coverFile = content.cover, planId = plan?.id;
  // The picture is a short-lived address the server hands out for the draft's file.
  useEffect(() => {
    if (!coverFile || !planId) return;
    let stale = false;
    void request<{ url: string }>(`${api}/${planId}/cover`, { method: "GET" }).then((result) => { if (!stale && result.ok) setCover({ file: coverFile, url: result.data.url }); });
    return () => { stale = true; };
  }, [api, coverFile, planId, request]);
  const suspended = plan?.status === "suspended";
  // Withdraw keeps the plan and everyone's progress; it exists once staff have it or have published it.
  const withdrawable = !!plan && !suspended && (plan.status === "submitted" || plan.published !== null);
  // A published plan's saved changes reach nobody until they are sent: the server keeps it "approved" meanwhile.
  const unsent = plan?.status === "approved" && (dirty || JSON.stringify(plan.draft) !== JSON.stringify(plan.published));

  function change(next: Partial<Content>) { put({ ...latest.current, ...next }); setDirty(true); setNotice(""); setError(""); }
  const setDay = (index: number, day: Day) => change({ days: content.days.map((item, at) => at === index ? day : item) });

  const failed = (status: number) => setError(t(status === 409 ? "changed" : "failed"));
  /**
   * Saves what is on screen. The fields stay open: what is typed while the save runs is kept and stays unsaved (`clean` is false). Null after
   * showing why nothing was saved.
   */
  async function save(): Promise<{ plan: Saved; clean: boolean } | null> {
    const stored = planRef.current;
    const sent = { ...latest.current, days: latest.current.days.map((day) => day.id || day.local ? day : { ...day, local: crypto.randomUUID() }) };
    put(sent);
    if (!sent.title.trim() || sent.days.some((day) => !day.passages.length)) { setError(t("incomplete")); return null; }
    if (sent.days.some((day) => !day.passages.every(validVerses))) { setError(t("checkVerses")); return null; }
    if (sent.days.some((day) => day.devotional && !day.devotional.text.trim())) { setError(t("devotionalIncomplete")); return null; }
    const body = sendable(sent);
    const result = await request<Saved>(stored ? `${api}/${stored.id}` : api, { method: stored ? "PUT" : "POST", body: stored ? { ...body, version: stored.version } : body });
    if (!result.ok) { failed(result.status); return null; }
    keep(result.data);
    const clean = latest.current === sent, answer = complete(result.data.draft);
    put(clean ? answer : withSavedIds(latest.current, sent, answer));
    setDirty(!clean);
    return { plan: result.data, clean };
  }
  async function run(work: () => Promise<void>) { setBusy(true); setError(""); setNotice(""); try { await work(); } finally { setBusy(false); } }
  /** A new plan moves to its own address after the first save. */
  const settle = (saved: Saved) => { if (!initial) router.replace(`${list}/${saved.id}`); router.refresh(); };
  // A new plan changes its address only once everything on screen is saved, so nothing typed meanwhile is lost.
  const onSave = () => run(async () => { const result = await save(); if (result?.clean) { setNotice(t("saved")); settle(result.plan); } });
  const step = (action: "submit" | "withdraw") => run(async () => {
    let saved = planRef.current;
    if (action === "submit" && (dirty || !saved)) {
      // Never send an older text than the screen's: save again while something was typed during the save.
      let result = await save();
      for (let again = 0; result && !result.clean && again < 3; again += 1) result = await save();
      if (result && !result.clean) setError(t("stillTyping"));
      if (!result?.clean) return;
      saved = result.plan;
    }
    if (!saved) return;
    const result = await request<Saved>(`${api}/${saved.id}`, { method: "PATCH", body: action === "submit" ? { action, version: saved.version } : { action } });
    // The delete dialog closes either way, so a failure is not hidden behind it.
    if (action === "withdraw") setDeleting(false);
    if (!result.ok) { failed(result.status); return; }
    keep(result.data);
    settle(result.data);
  });
  const remove = async () => {
    const result = await request(`${api}/${plan!.id}`, { method: "DELETE" });
    if (!result.ok) return t("failed");
    router.replace(list); router.refresh();
    return undefined;
  };

  // On a wide screen a day is always open beside the list; on a phone it opens in a sheet.
  const shownDay = wide ? Math.min(open ?? 0, content.days.length - 1) : open;
  const day = shownDay === null ? null : content.days[shownDay] ?? null;
  const planActions: PhoneAction[] = [
    { id: "withdraw", label: t("withdraw"), icon: Undo2, hidden: !withdrawable, onSelect: () => void step("withdraw") },
    { id: "delete", label: t("delete"), icon: Trash2, destructive: true, onSelect: () => setDeleting(true) },
  ];
  function move(from: number, to: number) {
    const days = [...content.days];
    days.splice(to, 0, ...days.splice(from, 1));
    change({ days }); setOpen(wide ? to : null);
  }
  const dayActions = (index: number): PhoneAction[] => [
    { id: "up", label: t("moveUp"), icon: ArrowUp, hidden: index === 0, onSelect: () => move(index, index - 1) },
    { id: "down", label: t("moveDown"), icon: ArrowDown, hidden: index === content.days.length - 1, onSelect: () => move(index, index + 1) },
    { id: "duplicate", label: t("duplicate"), icon: Copy, hidden: content.days.length >= 366, onSelect: () => { change({ days: content.days.toSpliced(index + 1, 0, structuredClone({ passages: content.days[index].passages, note: content.days[index].note, devotional: content.days[index].devotional })) }); setOpen(wide ? index + 1 : null); } },
    { id: "remove", label: t("removeDay"), icon: Trash2, destructive: true, hidden: content.days.length < 2, onSelect: () => { change({ days: content.days.filter((_, at) => at !== index) }); setOpen(wide ? Math.max(index - 1, 0) : null); } },
  ];
  const summary = (item: Day) => !item.passages.length ? t("noPassages")
    : [item.passages.map((passage) => formatReference(passage)).join(", "), ...(item.passages.length > 1 ? [t("passageCount", { count: item.passages.length })] : [])].reverse().join(" · ");

  const dayForm = (index: number, value: Day) => <div className="space-y-4">
    {value.passages.length > 0 && <ul className="space-y-4">{value.passages.map((passage, at) => {
      const name = formatReference({ book: passage.book, chapter: passage.chapter });
      const set = (next: Partial<Passage>) => setDay(index, { ...value, passages: value.passages.map((item, i) => i === at ? { ...item, ...next } : item) });
      return <li key={at}><div role="group" aria-label={name} className="space-y-2">
        <div className="flex items-center justify-between gap-2"><span className="truncate text-[15px] font-medium">{name}</span>
          <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removePassage", { reference: name })} onClick={() => setDay(index, { ...value, passages: value.passages.filter((_, i) => i !== at) })}><X aria-hidden="true" /></Button></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label htmlFor={`from-${at}`}>{t("fromVerse")}</Label><Input id={`from-${at}`} type="number" inputMode="numeric" min={1} max={200} className="h-11" value={passage.verse ?? ""} onChange={(event) => set({ verse: number(event.target.value) })} /></div>
          <div className="space-y-1.5"><Label htmlFor={`to-${at}`}>{t("toVerse")}</Label><Input id={`to-${at}`} type="number" inputMode="numeric" min={1} max={200} className="h-11" value={passage.endVerse ?? ""} onChange={(event) => set({ endVerse: number(event.target.value) })} /></div>
        </div>
      </div></li>;
    })}</ul>}
    {value.passages.length < 10 && <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={() => { setPicking(index); setOpen(wide ? index : null); }}><Plus aria-hidden="true" />{t("addPassage")}</Button>}
    <div className="space-y-1.5"><Label htmlFor="plan-devotional-title">{t("devotionalTitle")}</Label><Input id="plan-devotional-title" className="h-11" maxLength={120} value={devotionalOf(value).title}
      onChange={(event) => setDay(index, withDevotional(value, { ...devotionalOf(value), title: event.target.value }))} /></div>
    <div className="space-y-1.5"><Label htmlFor="plan-devotional">{t("devotionalText")}</Label><Textarea id="plan-devotional" maxLength={8000} rows={6} value={devotionalOf(value).text}
      onChange={(event) => setDay(index, withDevotional(value, { ...devotionalOf(value), text: event.target.value }))} /></div>
  </div>;

  return <div data-density="comfortable" className="mx-auto w-full max-w-2xl min-w-0 space-y-5 max-lg:-mb-[calc(1rem+env(safe-area-inset-bottom))] lg:max-w-6xl lg:pb-6" data-plan-editor="">
    {plan && <ShellHeaderPortal><div className="ms-auto"><PhoneMoreSheet title={t("options")} label={t("options")} actions={planActions} className="flex lg:flex" /></div></ShellHeaderPortal>}
    <h1 className="max-lg:sr-only text-page-title font-semibold tracking-tight">{plan ? content.title : t("newPlan")}</h1>
    {plan && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <StatusBadge tone={tone[plan.status]} label={t(planStatusKey[plan.status])} />
      {followed && <span>{followers === null ? t("fewFollowers") : t("followers", { count: followers })}</span>}
      {unsent && <span role="status">{t("unsent")}</span>}
    </div>}
    {plan?.reviewReason && <Alert variant="destructive"><AlertDescription>{plan.reviewReason}</AlertDescription></Alert>}

    <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="min-w-0 space-y-5">
        <div className="space-y-1.5"><Label htmlFor="plan-title">{t("name")}</Label><Input id="plan-title" className="h-11" maxLength={120} value={content.title} onChange={(event) => change({ title: event.target.value })} /></div>
        <div className="space-y-1.5"><Label htmlFor="plan-description">{t("description")}</Label><Textarea id="plan-description" maxLength={1000} rows={3} value={content.description} onChange={(event) => change({ description: event.target.value })} /></div>

        <div className="space-y-1.5">
          <p className="text-sm font-medium" id="plan-topics">{t("topics")} <span className="text-xs font-normal text-muted-foreground">{t("topicsLimit")}</span></p>
          <ToggleGroup type="multiple" variant="outline" spacing={2} aria-labelledby="plan-topics" className="w-full flex-wrap" value={content.topics}
            onValueChange={(topics) => { if (topics.length <= 3) change({ topics: topics as Content["topics"] }); }}>
            {PLAN_TOPICS.map((topic) => <ToggleGroupItem key={topic} value={topic} className="min-h-11 rounded-full px-4" disabled={content.topics.length >= 3 && !content.topics.includes(topic)}>{names(`topic.${topic}`)}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>

        <EventCoverPicker namespace="ReadingPlanEditor.cover" endpoint={`${api}/${plan?.id}`} saved={!!plan && !dirty} coverFileId={content.cover} version={plan?.version ?? 1}
          url={cover && cover.file === content.cover ? cover.url : null} onUrlFailed={() => setCover(null)} onBusyChange={setCoverBusy} disabled={busy}
          onChange={({ coverFileId, version }) => {
            put({ ...latest.current, cover: coverFileId });
            if (planRef.current) keep({ ...planRef.current, version, draft: { ...planRef.current.draft, cover: coverFileId } });
            router.refresh();
          }} />

        <section aria-labelledby="plan-days" className="space-y-2">
          <h2 id="plan-days" className="text-sm font-medium">{t("days")}</h2>
          <ul className="divide-y divide-[var(--hv-row-line)]">{content.days.map((item, index) => <li key={index} className="flex items-center gap-1">
            <Button type="button" variant="ghost" className="h-auto min-h-14 min-w-0 flex-1 justify-between gap-3 px-0 text-start has-[>svg]:px-0 lg:aria-current:bg-accent lg:aria-current:px-2" aria-current={wide && shownDay === index ? "true" : undefined} onClick={() => setOpen(index)} data-plan-day={index + 1}>
              <span className="min-w-0"><span className="block text-[15px] font-medium">{t("day", { number: index + 1 })}</span>
                <span className="block truncate text-xs font-normal text-muted-foreground">{summary(item)}</span></span>
              <ChevronRight aria-hidden="true" className="text-muted-foreground" />
            </Button>
            <PhoneMoreSheet title={t("day", { number: index + 1 })} label={t("dayOptions", { number: index + 1 })} actions={dayActions(index)} className="flex shrink-0 lg:flex" />
          </li>)}</ul>
          {content.days.length < 366 && <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={() => { change({ days: [...content.days, { passages: [] }] }); setOpen(content.days.length); }}><Plus aria-hidden="true" />{t("addDay")}</Button>}
        </section>
      </div>
      {wide && day && shownDay !== null && <section aria-labelledby="plan-day-title" className="min-w-0 space-y-4 rounded-xl border bg-card p-5 shadow-soft" data-plan-day-panel="">
        <h2 id="plan-day-title" className="text-base font-semibold">{t("day", { number: shownDay + 1 })}</h2>
        {dayForm(shownDay, day)}
      </section>}
    </div>

    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <p role="status" className="sr-only">{notice}</p>
    <div className="sticky bottom-0 -mx-4 flex gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:justify-end lg:border-t-0 lg:px-0">
      <Button type="button" variant="outline" className="h-12 flex-1 rounded-xl lg:h-11 lg:flex-none lg:px-8" disabled={busy || (!!plan && !dirty)} onClick={() => void onSave()}>{notice && !dirty ? t("saved") : t("save")}</Button>
      {!suspended && !(plan?.status === "submitted" && !dirty) && !(plan?.status === "approved" && !unsent) &&
        <Button type="button" className="h-12 flex-1 rounded-xl lg:h-11 lg:flex-none lg:px-8" disabled={busy} onClick={() => void step("submit")}>{t("send")}</Button>}
    </div>

    <PhoneSheet open={!wide && day !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
      {!wide && day && shownDay !== null && <PhoneSheetContent title={t("day", { number: shownDay + 1 })} closeLabel={t("close")}>
        <div data-density="comfortable" className="min-h-0 space-y-4 overflow-y-auto">
          {dayForm(shownDay, day)}
          <Button type="button" className="h-12 w-full rounded-xl" onClick={() => setOpen(null)}>{t("done")}</Button>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={picking !== null} onOpenChange={(next) => { if (!next) { setOpen(picking); setPicking(null); } }}>
      {picking !== null && <PhoneSheetContent title={t("addPassage")} closeLabel={t("close")} className="h-[80dvh]">
        <div data-density="comfortable" className="min-h-0 overflow-y-auto"><BibleClientProvider owner={null}><BookPicker onPick={(chosen) => {
          setDay(picking, { ...content.days[picking], passages: [...content.days[picking].passages, chosen] });
          setOpen(picking); setPicking(null);
        }} /></BibleClientProvider></div>
      </PhoneSheetContent>}
    </PhoneSheet>

    <ConfirmDialog open={destination !== null} onOpenChange={(next) => { if (!next) setDestination(null); }} title={t("leaveTitle")} confirmLabel={t("leave")} cancelLabel={t("cancel")} onConfirm={leave} />
    {!(withdrawable && followed) ? <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={t("deleteTitle")} description={followed ? losing : undefined} confirmLabel={t("delete")} cancelLabel={t("cancel")} onConfirm={remove} />
      // With followers, keeping their progress is the main choice.
      : <AlertDialog open={deleting} onOpenChange={setDeleting}><AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle><AlertDialogDescription>{losing}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="responsive">{t("cancel")}</AlertDialogCancel>
          <Button type="button" variant="outline" className="min-h-11 text-destructive" disabled={busy} onClick={() => void run(async () => { const failure = await remove(); if (failure) setError(failure); setDeleting(false); })}>{t("delete")}</Button>
          <AlertDialogAction size="responsive" disabled={busy} onClick={(event) => { event.preventDefault(); void step("withdraw"); }}>{t("withdrawInstead")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent></AlertDialog>}
  </div>;
}
