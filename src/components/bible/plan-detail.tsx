/** Harvest-owned composition, no kit code of its own: the shared PhoneDetailHeader, shadcn Item, Button, Toggle and Progress, and the shared PhoneMoreSheet. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, CircleCheck, CircleStop } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { Progress } from "@/components/ui/progress";
import { Toggle } from "@/components/ui/toggle";
import { chapterKey, formatReference } from "@/lib/bible/reference";
import { notify } from "@/lib/toast";

type Passage = { book: string; chapter: number; verse?: number; endVerse?: number };
/** No version in the address: the reader keeps the one the person chose. */
const passageHref = (passage: Passage) => `/bible?ref=${chapterKey(passage)}${passage.verse ? `&verse=${passage.verse}` : ""}`;
type Plan = { title: string; description: string; ministry: string; days: { passages: Passage[]; note?: string }[] };

export function PlanDetail({ planId, plan, signedIn, following, done: initial }: { planId: string; plan: Plan | null; signedIn: boolean; following: boolean; done: number[] }) {
  const t = useTranslations("ReadingPlans"), router = useRouter();
  const [done, setDone] = useState(initial), [followed, setFollowed] = useState(following), [busy, setBusy] = useState(false);
  // Days a newer version dropped are not counted.
  const read = plan ? done.filter((day) => day <= plan.days.length).length : 0;
  async function send(url: string, method: string, body?: unknown) {
    setBusy(true);
    try {
      const response = await fetch(url, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json() as { done?: number[] };
    } catch { notify.error(t("failed")); return null; }
    finally { setBusy(false); }
  }
  async function follow(next: boolean) {
    const saved = next ? await send("/api/account/reading-plans", "POST", { planId }) : await send(`/api/account/reading-plans/${planId}`, "DELETE");
    if (!saved) return;
    setFollowed(next); setDone(saved.done ?? []);
    if (!next && !plan) router.push("/bible/plans"); else router.refresh();
  }
  async function mark(day: number, read: boolean) {
    const saved = await send(`/api/account/reading-plans/${planId}`, "PATCH", { day, done: read });
    if (saved?.done) setDone(saved.done);
  }

  // The shared ••• sheet, here on every width (the reader pages have no list header to carry it).
  const menu = followed ? <PhoneMoreSheet title={t("options")} label={t("options")} className="flex lg:flex"
    actions={[{ id: "stop", label: t("stop"), icon: CircleStop, onSelect: () => { if (!busy) void follow(false); } }]} /> : null;

  return <div className="mx-auto w-full max-w-2xl space-y-4" data-reading-plan="">
    {/* Desktop's way back to the list (the phone has it in its header). */}
    <Button asChild variant="ghost" className="-ms-3 min-h-11 max-lg:hidden"><Link href="/bible/plans" prefetch={false}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" />{t("title")}</Link></Button>
    <div className="-mx-4 lg:hidden"><PhoneDetailHeader title={t("title")} backLabel={t("back")} onBack={() => router.push("/bible/plans")} action={menu} /></div>
    {!plan ? <EmptyState icon={Check} headingLevel={2} title={t("unavailable")} /> : <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-page-title font-semibold tracking-tight">{plan.title}</h1>
          <p className="text-sm text-muted-foreground">{t("listLine", { ministry: plan.ministry, days: plan.days.length })}</p>
          {plan.description && <p className="text-sm">{plan.description}</p>}
        </div>
        <div className="max-lg:hidden">{menu}</div>
      </div>
      {followed && <div className="space-y-2">
        <p className="text-sm font-medium" role="status">{t("progress", { done: read, total: plan.days.length })}</p>
        <Progress value={(read / plan.days.length) * 100} aria-label={t("progressLabel")} />
      </div>}
    </>}
    {!signedIn ? <Button asChild className="min-h-11 w-full"><Link href={`/sign-in?next=${encodeURIComponent(`/bible/plans/${planId}`)}`} prefetch={false}>{t("signIn")}</Link></Button>
      : !followed && plan && <Button type="button" className="min-h-11 w-full" disabled={busy} onClick={() => void follow(true)}>{t("follow")}</Button>}
    {plan && <ul className="space-y-2">
      {plan.days.map((day, index) => <li key={index}><Item variant="outline" className="rounded-2xl bg-card shadow-soft" data-plan-day={index + 1}>
        <ItemContent>
          <ItemTitle>{t("day", { number: index + 1 })}</ItemTitle>
          {day.note && <ItemDescription>{day.note}</ItemDescription>}
          <ul className="flex flex-wrap gap-x-4">{day.passages.map((passage) => <li key={`${passage.book}.${passage.chapter}.${passage.verse ?? 0}.${passage.endVerse ?? 0}`}>
            <Link href={passageHref(passage)} prefetch={false} className="flex min-h-11 min-w-11 items-center text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {formatReference(passage)}</Link>
          </li>)}</ul>
        </ItemContent>
        {/* Read: filled in the primary colour with a tick. Open: an empty circle. */}
        {followed && <Toggle variant="outline" className="size-11 shrink-0 rounded-full p-0 lg:size-11 lg:min-w-11 border-[1.5px] border-muted-foreground/80 data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
          pressed={done.includes(index + 1)} disabled={busy} aria-label={t("dayRead", { number: index + 1 })} onPressedChange={(next) => void mark(index + 1, next)}>
          {done.includes(index + 1) && <Check aria-hidden="true" className="size-5" />}</Toggle>}
      </Item></li>)}
    </ul>}
    {followed && plan && read === plan.days.length && <Item variant="outline" className="rounded-2xl bg-card shadow-soft" data-plan-completed="">
      <CircleCheck aria-hidden="true" className="size-6 text-primary" /><ItemContent><ItemTitle>{t("completed")}</ItemTitle></ItemContent>
    </Item>}
  </div>;
}
