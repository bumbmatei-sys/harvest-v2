/**
 * Harvest-owned composition, no kit code of its own: the shell header slot, PhoneSheet, the shared form fields, the Bible's own book and chapter picker,
 * DropdownMenu, AlertDialog and ConfirmDialog. Notes: docs/ui-sources.md.
 */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronRight, MoreHorizontal, Plus, X } from "lucide-react";
import { BookPicker } from "@/components/bible/book-picker";
import { planStatusKey } from "@/components/bible/plan-admin-list";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { BibleClientProvider } from "@/lib/bible/client";
import { formatReference } from "@/lib/bible/reference";

type Passage = { book: string; chapter: number; verse?: number; endVerse?: number };
type Day = { passages: Passage[]; note?: string };
type Content = { title: string; description: string; days: Day[] };
type Status = keyof typeof planStatusKey;
type Plan = { id: string; status: Status; version: number; reviewReason: string | null; draft: Content; published: Content | null; followers: number };
type Saved = Omit<Plan, "followers">;

const tone = { draft: "neutral", submitted: "info", approved: "success", rejected: "warning", suspended: "danger" } as const;
const validVerses = ({ verse, endVerse }: Passage) => (verse === undefined || (verse >= 1 && verse <= 200)) && (endVerse === undefined || (verse !== undefined && endVerse >= verse && endVerse <= 200));
const number = (value: string) => value === "" ? undefined : Math.trunc(Number(value));

export function PlanEditor({ tenantId, initial }: { tenantId: string; initial: Plan | null }) {
  const t = useTranslations("ReadingPlanEditor"), request = useRequest(), router = useRouter();
  const list = `/workspaces/${tenantId}/reading-plans`, api = `/api/workspaces/${tenantId}/reading-plans`;
  const [plan, setPlan] = useState<Saved | null>(initial), [content, setContent] = useState<Content>(initial?.draft ?? { title: "", description: "", days: [{ passages: [] }] });
  const [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [open, setOpen] = useState<number | null>(null), [picking, setPicking] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty || busy);
  const followers = initial?.followers ?? 0;
  const suspended = plan?.status === "suspended";
  // Withdraw keeps the plan and everyone's progress; it exists once staff have it or have published it.
  const withdrawable = !!plan && !suspended && (plan.status === "submitted" || plan.published !== null);

  function change(next: Partial<Content>) { setContent((current) => ({ ...current, ...next })); setDirty(true); setNotice(""); setError(""); }
  const setDay = (index: number, day: Day) => change({ days: content.days.map((item, at) => at === index ? day : item) });

  const failed = (status: number) => setError(t(status === 409 ? "changed" : "failed"));
  /** Saves what is on screen and returns the saved plan, or null after showing why not. */
  async function save(): Promise<Saved | null> {
    if (!content.title.trim() || content.days.some((day) => !day.passages.length)) { setError(t("incomplete")); return null; }
    if (content.days.some((day) => !day.passages.every(validVerses))) { setError(t("checkVerses")); return null; }
    const result = await request<Saved>(plan ? `${api}/${plan.id}` : api, { method: plan ? "PUT" : "POST", body: plan ? { ...content, version: plan.version } : content });
    if (!result.ok) { failed(result.status); return null; }
    setPlan(result.data); setContent(result.data.draft); setDirty(false);
    return result.data;
  }
  async function run(work: () => Promise<void>) { setBusy(true); setError(""); setNotice(""); try { await work(); } finally { setBusy(false); } }
  /** A new plan moves to its own address after the first save. */
  const settle = (saved: Saved) => { if (!initial) router.replace(`${list}/${saved.id}`); router.refresh(); };
  const onSave = () => run(async () => { const saved = await save(); if (saved) { setNotice(t("saved")); settle(saved); } });
  const step = (action: "submit" | "withdraw") => run(async () => {
    const saved = action === "submit" && (dirty || !plan) ? await save() : plan;
    if (!saved) return;
    const result = await request<Saved>(`${api}/${saved.id}`, { method: "PATCH", body: action === "submit" ? { action, version: saved.version } : { action } });
    if (!result.ok) { failed(result.status); return; }
    setPlan(result.data);
    if (action === "withdraw") setDeleting(false);
    settle(result.data);
  });
  const remove = async () => {
    const result = await request(`${api}/${plan!.id}`, { method: "DELETE" });
    if (!result.ok) return t("failed");
    router.replace(list); router.refresh();
    return undefined;
  };

  const day = open === null ? null : content.days[open];
  const menu = plan && <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("options")}><MoreHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      {withdrawable && <DropdownMenuItem className="min-h-11" onSelect={() => void step("withdraw")}>{t("withdraw")}</DropdownMenuItem>}
      <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => setDeleting(true)}>{t("delete")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;

  return <div className="mx-auto w-full max-w-2xl min-w-0 space-y-5 pb-6" data-plan-editor="">
    {menu && <ShellHeaderPortal><div className="ms-auto">{menu}</div></ShellHeaderPortal>}
    <h1 className="max-lg:sr-only text-page-title font-semibold tracking-tight">{plan ? content.title : t("newPlan")}</h1>
    {plan && <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <StatusBadge tone={tone[plan.status]} label={t(planStatusKey[plan.status])} />
      {followers > 0 && <span>{t("followers", { count: followers })}</span>}
    </div>}
    {plan?.reviewReason && <Alert variant="destructive"><AlertDescription>{plan.reviewReason}</AlertDescription></Alert>}

    <div className="space-y-1.5"><Label htmlFor="plan-title">{t("name")}</Label><Input id="plan-title" className="h-11" maxLength={120} value={content.title} onChange={(event) => change({ title: event.target.value })} /></div>
    <div className="space-y-1.5"><Label htmlFor="plan-description">{t("description")}</Label><Textarea id="plan-description" maxLength={1000} rows={3} value={content.description} onChange={(event) => change({ description: event.target.value })} /></div>

    <section aria-labelledby="plan-days" className="space-y-2">
      <h2 id="plan-days" className="text-sm font-medium">{t("days")}</h2>
      <ul className="divide-y divide-[var(--hv-row-line)]">{content.days.map((item, index) => <li key={index}>
        <Button type="button" variant="ghost" className="h-auto min-h-14 w-full justify-between gap-3 px-1 text-start" onClick={() => setOpen(index)} data-plan-day={index + 1}>
          <span className="min-w-0"><span className="block text-[15px] font-medium">{t("day", { number: index + 1 })}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">{item.passages.length ? item.passages.map((passage) => formatReference(passage)).join(", ") : t("noPassages")}</span></span>
          <ChevronRight aria-hidden="true" className="text-muted-foreground" />
        </Button>
      </li>)}</ul>
      {content.days.length < 366 && <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => { change({ days: [...content.days, { passages: [] }] }); setOpen(content.days.length); }}><Plus aria-hidden="true" />{t("addDay")}</Button>}
    </section>

    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <p role="status" className="sr-only">{notice}</p>
    <div className="flex gap-2">
      <Button type="button" variant="outline" className="min-h-11 flex-1" disabled={busy || (!!plan && !dirty)} onClick={() => void onSave()}>{notice && !dirty ? t("saved") : t("save")}</Button>
      {!suspended && !(plan?.status === "submitted" && !dirty) && !(plan?.status === "approved" && !dirty) &&
        <Button type="button" className="min-h-11 flex-1" disabled={busy} onClick={() => void step("submit")}>{t("send")}</Button>}
    </div>

    <PhoneSheet open={day !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
      {day && open !== null && <PhoneSheetContent title={t("day", { number: open + 1 })} closeLabel={t("close")}>
        <div className="min-h-0 space-y-4 overflow-y-auto">
          {day.passages.length > 0 && <ul className="space-y-3">{day.passages.map((passage, index) => {
            const name = formatReference({ book: passage.book, chapter: passage.chapter });
            const set = (next: Partial<Passage>) => setDay(open, { ...day, passages: day.passages.map((item, at) => at === index ? { ...item, ...next } : item) });
            return <li key={index} className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_2.75rem] items-center gap-2">
              <span className="truncate text-[15px]">{name}</span>
              <Input type="number" inputMode="numeric" min={1} max={200} className="h-11" aria-label={t("fromVerseOf", { reference: name })} placeholder={t("fromVerse")} value={passage.verse ?? ""} onChange={(event) => set({ verse: number(event.target.value) })} />
              <Input type="number" inputMode="numeric" min={1} max={200} className="h-11" aria-label={t("toVerseOf", { reference: name })} placeholder={t("toVerse")} value={passage.endVerse ?? ""} onChange={(event) => set({ endVerse: number(event.target.value) })} />
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("removePassage", { reference: name })} onClick={() => setDay(open, { ...day, passages: day.passages.filter((_, at) => at !== index) })}><X aria-hidden="true" /></Button>
            </li>;
          })}</ul>}
          {day.passages.length < 10 && <Button type="button" variant="outline" className="min-h-11 w-full" onClick={() => { setPicking(open); setOpen(null); }}><Plus aria-hidden="true" />{t("addPassage")}</Button>}
          <div className="space-y-1.5"><Label htmlFor="plan-note">{t("dayNote")}</Label><Textarea id="plan-note" maxLength={1000} rows={3} value={day.note ?? ""} onChange={(event) => setDay(open, { passages: day.passages, ...(event.target.value ? { note: event.target.value } : {}) })} /></div>
          <Button type="button" className="min-h-11 w-full" onClick={() => setOpen(null)}>{t("done")}</Button>
          {content.days.length > 1 && <Button type="button" variant="ghost" className="min-h-11 w-full text-destructive" onClick={() => { change({ days: content.days.filter((_, at) => at !== open) }); setOpen(null); }}>{t("removeDay")}</Button>}
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={picking !== null} onOpenChange={(next) => { if (!next) { setOpen(picking); setPicking(null); } }}>
      {picking !== null && <PhoneSheetContent title={t("addPassage")} closeLabel={t("close")}>
        <div className="min-h-0 overflow-y-auto"><BibleClientProvider owner={null}><BookPicker onPick={(chosen) => {
          setDay(picking, { ...content.days[picking], passages: [...content.days[picking].passages, chosen] });
          setOpen(picking); setPicking(null);
        }} /></BibleClientProvider></div>
      </PhoneSheetContent>}
    </PhoneSheet>

    <ConfirmDialog open={destination !== null} onOpenChange={(next) => { if (!next) setDestination(null); }} title={t("leaveTitle")} confirmLabel={t("leave")} cancelLabel={t("cancel")} onConfirm={leave} />
    {!(withdrawable && followers > 0) ? <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={t("deleteTitle")} description={followers > 0 ? t("deleteFollowers", { count: followers }) : undefined} confirmLabel={t("delete")} cancelLabel={t("cancel")} onConfirm={remove} />
      // With followers, keeping their progress is the main choice.
      : <AlertDialog open={deleting} onOpenChange={setDeleting}><AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle><AlertDialogDescription>{t("deleteFollowers", { count: followers })}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel size="responsive">{t("cancel")}</AlertDialogCancel>
          <Button type="button" variant="outline" className="min-h-11 text-destructive" disabled={busy} onClick={() => void run(async () => { const failure = await remove(); if (failure) setError(failure); setDeleting(false); })}>{t("delete")}</Button>
          <AlertDialogAction size="responsive" disabled={busy} onClick={(event) => { event.preventDefault(); void step("withdraw"); }}>{t("withdrawInstead")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent></AlertDialog>}
  </div>;
}
