/** Harvest-owned composition: the shared PhoneRoundButton, PhoneMoreSheet and EmptyState, shadcn Item, Button, AspectRatio. Notes: docs/ui-sources. */
"use client";
import { printableDay } from "@/lib/calendar-day";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { BookOpenText, Check, ChevronRight, X } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Button } from "@/components/ui/button";
import { useBibleClient } from "@/lib/bible/client";
import { formatReference } from "@/lib/bible/reference";
import { addDays, dayParts, DEVOTIONAL_PART, isBehind, nextDay, passagePart, type PlanDay } from "@/lib/reading-plan";
import { cn } from "@/lib/utils";
import { PlanCover } from "./plan-cover";
import { useToday } from "./plan-dates";
import { PlanMenu } from "./plan-menu";
import { planHref } from "./plan-rows";
import { usePlanRequest } from "./use-plan-request";

export type FollowedPlan = { id: string; title: string; cover: string | null; days: PlanDay[] | null; startDate: string; done: number[]; parts: Record<string, string[]> };

/** The finished parts of one day; a day ticked whole (before parts were kept) has them all. */
export const readParts = (plan: Pick<FollowedPlan, "parts" | "done">, day: number, all: string[]) => plan.parts[day] ?? (plan.done.includes(day) ? all : []);

export function OverviewScreen({ initial }: { initial: FollowedPlan }) {
  const t = useTranslations("ReadingPlans"), format = useFormatter(), router = useRouter(), today = useToday(), { busy, send } = usePlanRequest(), client = useBibleClient();
  const [plan, setPlan] = useState(initial);
  const days = plan.days ?? [];
  const [chosen, setChosen] = useState<number | null>(null);
  const day = chosen ?? nextDay(plan.done, days.length);
  const [version, setVersion] = useState("");
  useEffect(() => { void client.personal.getSettings().then((settings) => setVersion(settings.version)).catch(() => undefined); }, [client]);
  const strip = useRef<HTMLUListElement>(null);
  // The day being read starts in view; only the row moves.
  useEffect(() => {
    const row = strip.current, tile = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && tile) row.scrollLeft = tile.offsetLeft - row.clientWidth / 2 + tile.clientWidth / 2;
  }, [day]);
  const close = () => router.push("/bible/plans?view=mine");

  async function toggle(part: string, read: boolean) {
    if (!await send(`/api/account/reading-plans/${plan.id}`, "PATCH", { day: days[day - 1].id ?? day, part, read })) return;
    setPlan((now) => {
      const all = dayParts(days[day - 1]), mine = readParts(now, day, all), next = read ? [...new Set([...mine, part])] : mine.filter((item) => item !== part);
      const done = read && all.every((item) => next.includes(item)) ? [...new Set([...now.done, day])] : read ? now.done : now.done.filter((item) => item !== day);
      return { ...now, done, parts: { ...now.parts, [day]: next } };
    });
    router.refresh();
  }
  async function catchUp() {
    if (!today || !await send(`/api/account/reading-plans/${plan.id}`, "PATCH", { catchUp: today })) return;
    setPlan((now) => ({ ...now, startDate: addDays(today, 1 - nextDay(now.done, days.length)) }));
    router.refresh();
  }

  const header = <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2 pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 lg:pt-0">
    <PhoneRoundButton label={t("close")} onClick={close}><X aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
    <h1 className="truncate text-center text-[15px] font-medium">{t("overview")}</h1>
    <PlanMenu planId={plan.id} title={plan.title} />
  </div>;
  if (!plan.days) return <div className="mx-auto w-full max-w-2xl" data-plan-overview="">{header}<EmptyState icon={BookOpenText} headingLevel={2} title={t("unavailable")} /></div>;

  const all = dayParts(days[day - 1]), read = readParts(plan, day, all);
  const behind = today !== null && isBehind(plan.done, days.length, plan.startDate, today);
  const label = (part: string) => part === DEVOTIONAL_PART ? t("devotional") : formatReference(days[day - 1].passages.find((ref) => passagePart(ref) === part)!);
  const readHref = (part?: string) => `${planHref(plan.id)}/read?day=${day}${part ? `&part=${encodeURIComponent(part)}` : ""}`;

  return <div className="mx-auto w-full max-w-2xl lg:max-w-3xl" data-plan-overview="">
    {header}
    <div className="space-y-5 pt-2">
      <div className="mx-auto w-full max-w-md"><AspectRatio ratio={16 / 9} className="overflow-hidden rounded-3xl shadow-soft"><PlanCover id={plan.id} title={plan.title} cover={plan.cover} /></AspectRatio></div>
      {/* A drawn cover already shows the name, so it is not written twice. */}
      <h2 className={cn("text-center text-xl font-bold tracking-tight text-balance", !plan.cover && "sr-only")}>{plan.title}</h2>
      <ul ref={strip} className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-plan-days="">
        {days.map((_, index) => {
          const number = index + 1, date = addDays(plan.startDate, index), isToday = date === today, shown = format.dateTime(printableDay(date), { timeZone: "UTC", day: "numeric", month: "short" });
          return <li key={number} className="shrink-0">
            <button type="button" aria-current={number === day ? "true" : undefined} aria-label={t("dayTile", { day: number, date: shown })} onClick={() => setChosen(number)}
              className={cn("flex h-[4.5rem] w-16 flex-col items-center justify-center gap-0.5 rounded-2xl border bg-card outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                isToday && "border-primary", number === day && "bg-foreground/10")}>
              <span className="flex items-center gap-0.5 text-lg font-bold">{number}{plan.done.includes(number) && <Check aria-hidden="true" className="size-4 text-primary" />}</span>
              <span className={cn("rounded-full px-1.5 text-xs", isToday ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{shown}</span>
            </button>
          </li>;
        })}
      </ul>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <p className="text-[15px] font-semibold" role="status">{t("dayOf", { day, total: days.length })}</p>
        {behind ? <Button type="button" variant="secondary" className="min-h-11 rounded-full" disabled={busy} onClick={() => void catchUp()}>{t("catchUp")}</Button>
          : today !== null && <span className="rounded-full bg-secondary px-3 py-1 text-xs font-medium">{t("onTrack")}</span>}
      </div>
      <ul className="divide-y rounded-2xl border bg-card shadow-soft" data-plan-parts="">
        {all.map((part) => { const done = read.includes(part), name = label(part); return <li key={part} className="flex items-center gap-1 pr-2 pl-1">
          <button type="button" aria-pressed={done} disabled={busy} aria-label={t(done ? "markUnread" : "markRead", { name })} onClick={() => void toggle(part, !done)}
            className="grid size-11 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span className={cn("grid size-6 place-items-center rounded-full border-[1.5px]", done ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground")}>{done && <Check aria-hidden="true" className="size-4" />}</span>
          </button>
          <Link href={readHref(part)} prefetch={false} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-2 outline-none focus-visible:underline">
            <span className="min-w-0 truncate text-[15px] font-medium">{name}{part !== DEVOTIONAL_PART && version && <span className="ml-2 text-xs font-normal text-muted-foreground">{version}</span>}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </li>; })}
      </ul>
    </div>
    <div className="sticky bottom-0 bg-gradient-to-t from-background via-background to-transparent pt-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <Button asChild className="min-h-12 w-full rounded-full text-base"><Link href={readHref()} prefetch={false}>{t(read.length ? "continue" : "startReading")}</Link></Button>
    </div>
  </div>;
}
