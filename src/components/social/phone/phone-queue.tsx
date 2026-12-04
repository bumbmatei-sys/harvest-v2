/** Harvest-owned (no kit code since the founder review of 3 Dec 2026; the event-calendar4 month view was removed). Layout: the founder's harvest-mobile prototype; notes in docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { ArrowRight, CalendarClock, ChevronRight, Files, Settings2, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneScheduleMenu } from "@/components/social/phone/phone-schedule-menu";
import type { PlannerItem, Schedule } from "@/lib/social/api";

/** A list heading on the phone Publish pages (prototype `section()`): the muted title and, when given, a link on the right ("See all →"). */
export function PhoneSectionHead({ title, action }: { title: string; action?: { label: string; href?: string; onClick?: () => void; testId?: string } }) {
  const link = "text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center gap-1.5 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 rounded-md";
  return <div className="flex items-center justify-between gap-3">
    <h2 className="text-muted-foreground text-base">{title}</h2>
    {action && (action.href
      ? <Link href={action.href} prefetch={false} className={link} data-testid={action.testId}>{action.label}<ArrowRight className="size-4" aria-hidden="true" /></Link>
      : <button type="button" onClick={action.onClick} className={link} data-testid={action.testId}>{action.label}<ArrowRight className="size-4" aria-hidden="true" /></button>)}
  </div>;
}

/** The prototype's `empty()`: an icon tile, a title, one line and a button to start a post; optional link under it (in a card on Scheduled). */
export function PhoneEmpty({ icon: Icon, title, body, action, href, link, card, testId }: {
  icon: LucideIcon; title: string; body: string; action: string; href: string; link?: { label: string; onClick: () => void }; card?: boolean; testId: string;
}) {
  return <div className={cn("flex flex-col items-center gap-3 px-6 text-center", card ? "bg-card rounded-2xl border pt-10 pb-4" : "py-8")} data-testid={testId}>
    <span className="bg-muted text-muted-foreground flex size-12 items-center justify-center rounded-xl"><Icon className="size-6" aria-hidden="true" /></span>
    <h3 className="text-base font-semibold">{title}</h3>
    <p className="text-muted-foreground text-sm">{body}</p>
    <Button asChild size="responsive" className="h-11 rounded-full px-7 text-base"><Link href={href} prefetch={false}>{action}</Link></Button>
    {link && <Button type="button" variant="link" size="responsive" className="text-muted-foreground mt-3" onClick={link.onClick}>{link.label}</Button>}
  </div>;
}

/**
 * The Scheduled page on phones, as the founder's prototype (`scheduledScreen`): the schedule select and the round posting-times button; the Drafts
 * row; Upcoming (post cards, or one card with Create a post and Edit posting times); posts that need attention (only when there are any); Sent.
 * Every card opens the post dialog with its actions (move, duplicate, cancel, retry).
 */
export function PhoneQueue({ schedules, schedule, onSchedule, onNewSchedule, onManage, draftCount, onDrafts, newPostHref, items, failed, upcoming, attention, sent, renderCard }: {
  schedules: readonly Schedule[]; schedule: string; onSchedule: (id: string) => void; onNewSchedule: () => void; onManage: () => void;
  draftCount: number; onDrafts: () => void; newPostHref: string;
  items: PlannerItem[] | null; failed: boolean; upcoming: readonly PlannerItem[][]; attention: readonly PlannerItem[][]; sent: readonly PlannerItem[][];
  renderCard: (entry: PlannerItem[], kind: "scheduled" | "sent" | "attention") => React.ReactNode;
}) {
  const t = useTranslations("SocialPhone.queue"), p = useTranslations("SocialPublish.planner");

  const controls = <div className="flex items-center justify-between gap-3">
    <PhoneScheduleMenu schedules={schedules} value={schedule} onChange={onSchedule} onNew={onNewSchedule} onManage={onManage} />
    <PhoneRoundButton label={t("postingTimes")} onClick={onManage} data-testid="queue-posting-times"><Settings2 aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
  </div>;

  const draftsRow = <button type="button" onClick={onDrafts} data-testid="drafts-row"
    className="bg-card flex min-h-14 w-full items-center gap-3 rounded-2xl border px-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <Files className="text-muted-foreground size-5" aria-hidden="true" />
    <span className="flex-1 text-base">{p("draftsTitle")}</span>
    <span className="text-muted-foreground tabular-nums" data-testid="draft-count">{draftCount}</span>
    <ChevronRight className="text-muted-foreground size-5" aria-hidden="true" />
  </button>;

  const empty = <PhoneEmpty card testId="queue-empty" icon={CalendarClock} title={t("emptyTitle")} body={t("emptyBody")} action={t("createPost")} href={newPostHref} link={{ label: t("changeTimes"), onClick: onManage }} />;

  return <div className="flex min-w-0 flex-col gap-4" data-testid="phone-queue">
    <h1 className="sr-only">{t("title")}</h1>
    {controls}
    {draftsRow}
    {items === null && !failed ? <Skeleton className="h-64 w-full" /> : failed ? <Alert variant="destructive" role="alert"><AlertDescription>{p("loadFailed")}</AlertDescription></Alert>
      : <div className="flex flex-col gap-4" data-testid="queue-list">
        {attention.length > 0 && <section className="space-y-3" data-testid="attention"><PhoneSectionHead title={p("attention", { count: attention.length })} />{attention.map((entry) => renderCard(entry, "attention"))}</section>}
        <section className="space-y-3">
          <PhoneSectionHead title={t("upcoming")} action={upcoming.length > 0 ? { label: p("newPost"), href: newPostHref, testId: "queue-new-post" } : undefined} />
          {upcoming.length === 0 ? empty : upcoming.map((entry) => renderCard(entry, "scheduled"))}
        </section>
        <section className="space-y-3"><PhoneSectionHead title={p("sent")} />
          {sent.length === 0 ? <p className="text-muted-foreground text-sm">{p("nothingSent")}</p> : sent.map((entry) => renderCard(entry, "sent"))}</section>
      </div>}
  </div>;
}
