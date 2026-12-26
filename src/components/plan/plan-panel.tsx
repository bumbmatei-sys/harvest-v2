/* Built from the installed shadcn Card, Button, Badge, Progress and ToggleGroup (no kit code), after the founder's drawing docs/design/reference/pricing. */
"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations, useFormatter } from "next-intl";
import { Bell, Check, ChevronDown, Clock } from "lucide-react";
import { usePlanLines, useSoonLine } from "@/components/plan/plan-lines";
import { IntervalSwitch, useDollars, usePlanPrice } from "@/components/plan/plan-price";
import { usePlanUsage } from "@/components/plan/use-plan-usage";
import { useAmount } from "@/components/plan/use-allowance";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequest } from "@/hooks/use-request";
import { packMonths, planExtras, planIds, recommendedPlan, type BillingInterval, type MeterId, type PlanId, paidPlanIds, type PaidPlanId } from "@/lib/plan-catalog";
import { isNotIncluded, percentUsed, usageMeters, type MeterUsageView, type PlanUsageView } from "@/lib/plan-usage";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** The meters shown before "Show all". */
const firstMeters: readonly MeterId[] = ["contacts", "tasks", "storageBytes", "communityMembers"];
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const isWish = (id: PlanId): id is PaidPlanId => (paidPlanIds as readonly PlanId[]).includes(id);
const picture = (id: PlanId) => `/onboarding/plan-${id === "organization" ? "max" : id}.webp`;

/**
 * Settings > Plan and usage (owners only): the current plan, its usage, the plans with their prices and what can be added later. Nothing here buys or
 * changes a plan (billing is not open); "Tell me when it opens" only remembers the plan.
 */
export function PlanPanel({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Plans");
  const { state, retry } = usePlanUsage(tenantId);
  if (state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={retry}>{t("retry")}</Button></AlertDescription></Alert>;
  if (state.status === "loading") return <div className="max-w-2xl space-y-4" aria-busy="true" data-plan-loading=""><Skeleton className="h-16 w-full" /><Skeleton className="h-32 w-full" /></div>;
  return <Loaded tenantId={tenantId} usage={state.usage} />;
}

function Heading({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="mx-1 mb-2 flex min-h-6 items-center justify-between gap-3"><h3 className="text-sm font-medium text-muted-foreground">{children}</h3>{action}</div>;
}

function Loaded({ tenantId, usage }: { tenantId: string; usage: PlanUsageView }) {
  const t = useTranslations("Plans");
  const [interval, setInterval] = useState<BillingInterval>("year"), [all, setAll] = useState(false);
  const price = usePlanPrice(interval), current = price(usage.plan);
  return <div className="max-w-2xl space-y-6" data-plan-panel="">
    <Card className="flex-row items-center gap-3 border-0 p-2.5 shadow-soft" data-plan-current="">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small local file with a fixed size. */}
      <img src={picture(usage.plan)} alt="" width={76} height={76} className="size-[76px] shrink-0 rounded-xl object-cover" />
      <div className="min-w-0">
        <p className="text-xl font-semibold tracking-tight">{t(`names.${usage.plan}`)}</p>
        <p className="text-sm text-muted-foreground"><strong className="text-foreground">{current.amount}</strong> {current.unit}</p>
        {usage.plan === "free" && <p className="text-sm text-muted-foreground">{t("noCard")}</p>}
      </div>
    </Card>
    <section>
      {usage.override ? <>
        <Heading>{t("sections.usage")}</Heading>
        <Card className="border-0 px-4 py-3 shadow-soft" data-plan-no-limits=""><p className="text-[15px]">{t("noLimits")}</p></Card>
      </> : <>
        <Heading action={<Button type="button" variant="ghost" className="-my-2.5 min-h-11 px-1 font-semibold text-primary" onClick={() => setAll(!all)}>{t(all ? "showLess" : "showAll")}</Button>}>{t("sections.usage")}</Heading>
        {/* One card with inset lines on a phone, as drawn; two cards a row on a computer. */}
        <div className="overflow-hidden rounded-xl bg-card shadow-soft sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:rounded-none sm:bg-transparent sm:shadow-none" data-plan-usage-list="">
          {(all ? usageMeters : firstMeters).map((meter) => <Meter key={meter} usage={usage.meters[meter]} />)}</div>
      </>}
    </section>
    <Plans tenantId={tenantId} current={usage.plan} interval={interval} onInterval={setInterval} />
    <Extras free={usage.plan === "free"} />
  </div>;
}

/** One meter: what is used of the limit, with its state in words once it is getting full. */
function Meter({ usage }: { usage: MeterUsageView }) {
  const t = useTranslations("Plans"), amount = useAmount(), format = useFormatter();
  // As drawn, the two the screens call by another name than the limit sentences do.
  const name = usage.meter === "contacts" || usage.meter === "storageBytes" ? t(`usageNames.${usage.meter}`) : sentence(t(`meters.${usage.meter}`)), limited = typeof usage.limit === "number" && !isNotIncluded(usage);
  const used = usage.meter === "storageBytes" ? amount(usage.meter, usage.used) : format.number(usage.used);
  const value = isNotIncluded(usage) ? t("notIncluded") : !limited ? t("noLimit", { used }) : t("usedOf", { used, limit: amount(usage.meter, usage.limit as number) });
  const state = !limited || usage.state === "ok" ? null : usage.state;
  return <div className="relative flex flex-col gap-2 px-4 py-3 max-sm:[&+*]:before:absolute max-sm:[&+*]:before:inset-x-4 max-sm:[&+*]:before:top-0 max-sm:[&+*]:before:border-t max-sm:[&+*]:before:border-border sm:rounded-xl sm:bg-card sm:shadow-soft" data-plan-meter={usage.meter}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 sm:flex-nowrap"><span className="min-w-0 text-[15px]">{name}</span>
      <span className={cn("text-sm text-muted-foreground tabular-nums sm:shrink-0 sm:text-end", state === "warn80" && "text-warning", (state === "warn95" || state === "full") && "text-destructive")}>
        {state ? t("pair", { first: value, second: t(`state.${state}`) }) : value}</span></div>
    {/* A meter that is getting full colours its bar as its words; the empty part is grey. */}
    {limited && <Progress value={percentUsed(usage.used, usage.limit as number)} aria-label={name}
      className={cn("h-1.5 bg-muted", state === "warn80" && "[&>[data-slot=progress-indicator]]:bg-warning", (state === "warn95" || state === "full") && "[&>[data-slot=progress-indicator]]:bg-destructive")} />}
  </div>;
}

function Plans({ tenantId, current, interval, onInterval }: { tenantId: string; current: PlanId; interval: BillingInterval; onInterval: (interval: BillingInterval) => void }) {
  const t = useTranslations("Plans"), forPlan = useTranslations("Plans.for"), lines = usePlanLines(), price = usePlanPrice(interval), request = useRequest();
  const soon = useSoonLine();
  const [open, setOpen] = useState<PlanId | null>(null), [wish, setWish] = useState<PaidPlanId | null>(null);
  // Once someone has tapped, the answer to the first read is older than what is on screen.
  const tapped = useRef(false);
  useEffect(() => {
    let live = true;
    void request<{ plan: PaidPlanId | null; interval: BillingInterval | null }>(`/api/workspaces/${tenantId}/plan-wish`, { method: "GET" }).then((result) => {
      if (!live || !result.ok || tapped.current) return;
      setWish(result.data.plan);
      // Open on the billing period they asked about.
      if (result.data.interval) onInterval(result.data.interval);
    });
    return () => { live = false; };
  }, [tenantId, request, onInterval]);
  async function save(next: PaidPlanId | null, billing: BillingInterval, before: PaidPlanId | null) {
    tapped.current = true;
    setWish(next);
    const result = await request(`/api/workspaces/${tenantId}/plan-wish`, { method: "PUT", body: { plan: next, interval: billing } });
    if (!result.ok) { setWish(before); notify.error(t("wishFailed")); }
  }
  const tell = (plan: PaidPlanId) => save(wish === plan ? null : plan, interval, wish);
  function change(next: BillingInterval) {
    tapped.current = true;
    onInterval(next);
    // The wish keeps the billing period that is chosen now.
    if (wish) void save(wish, next, wish);
  }
  return <section>
    <Heading>{t("sections.plans")}</Heading>
    <IntervalSwitch value={interval} onChange={change} className="mb-2.5 sm:w-72" />
    <Card className="gap-0 overflow-hidden border-0 p-0 shadow-soft">
      <ul className="m-0 list-none p-0">{planIds.map((id) => {
        const shown = price(id), best = id === recommendedPlan, expanded = open === id;
        return <li key={id} data-plan-card={id} className={cn("relative [&+li]:before:absolute [&+li]:before:start-[68px] [&+li]:before:end-3.5 [&+li]:before:top-0 [&+li]:before:border-t [&+li]:before:border-border", best && "bg-primary/10")}>
          <button type="button" aria-expanded={expanded} aria-controls={`plan-${id}`} onClick={() => setOpen(expanded ? null : id)}
            className="flex min-h-16 w-full items-center gap-3 px-2.5 py-2 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-[374px]:gap-2 max-[374px]:px-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- a small local file with a fixed size. */}
            <img src={picture(id)} alt="" width={46} height={46} className="size-[46px] shrink-0 rounded-xl object-cover max-[374px]:size-10" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-x-2 whitespace-nowrap max-[374px]:gap-x-1"><b className="text-base font-semibold">{t(`names.${id}`)}</b>{best && id !== current && <Badge className="rounded-full">{t("recommended")}</Badge>}</span>
              <span className="block text-[13px] text-muted-foreground"><strong className="text-foreground">{shown.amount}</strong> {shown.unit}
                {id !== "free" && interval === "year" && <span className="block sm:ms-1 sm:inline sm:before:content-['·_']">{shown.note}</span>}</span>
            </span>
            {id === current ? <Badge variant="secondary" className="bg-primary/10 text-primary">{t("yourPlan")}</Badge> : id !== "free" && <Badge variant="secondary" className={cn(best && "bg-card")}>{t("comingSoon")}</Badge>}
            <ChevronDown aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground", expanded && "rotate-180")} />
          </button>
          {expanded && <div id={`plan-${id}`} className="px-4 pb-4 sm:ps-[70px]">
            <p className="mb-2.5 text-sm text-muted-foreground">{forPlan(id)}</p>
            <ul className="m-0 grid list-none gap-1.5 p-0 text-sm sm:grid-cols-2">{lines(id).map((line) => soon(line)
              ? <li key={line} className="flex gap-2 text-muted-foreground" data-plan-soon=""><Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{line}</li>
              : <li key={line} className="flex gap-2"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{line}</li>)}</ul>
            {isWish(id) && id !== current && <Button type="button" variant="secondary" aria-pressed={wish === id} onClick={() => void tell(id)}
              className={cn("mt-3.5 min-h-11 w-full rounded-full font-semibold sm:w-auto", best && "bg-card")}>
              {wish === id ? <Check aria-hidden="true" /> : <Bell aria-hidden="true" />}{t(wish === id ? "wished" : "wish")}</Button>}
          </div>}
        </li>;
      })}</ul>
    </Card>
  </section>;
}

/** What paid plans will be able to add: a price and no button. */
function Extras({ free }: { free: boolean }) {
  const t = useTranslations("Plans"), dollars = useDollars(), amount = useAmount();
  const name = (extra: typeof planExtras[number]) => extra.id === "storage" ? t("extras.storage", { size: amount("storageBytes", extra.bytes) })
    : extra.id === "newsletter" ? t("extras.newsletter", { count: extra.emails }) : t(`extras.${extra.id}`);
  return <section data-plan-extras="">
    <Heading action={<Badge variant="secondary" className="bg-muted text-muted-foreground">{t("comingSoon")}</Badge>}>{t("extras.title")}</Heading>
    <Card className="gap-0 border-0 p-0 shadow-soft">
      <ul className="m-0 list-none p-0">{planExtras.map((extra) => <li key={extra.id} className="relative px-4 py-3 [&+li]:before:absolute [&+li]:before:inset-x-4 [&+li]:before:top-0 [&+li]:before:border-t [&+li]:before:border-border">
        <b className="block text-[15px] font-semibold">{name(extra)}</b>
        <span className="text-[13px] text-muted-foreground"><strong className="text-foreground">{dollars(extra.cents)}</strong> {extra.once ? t("extras.once", { months: packMonths }) : t("price.aMonth")}</span>
      </li>)}</ul>
    </Card>
    {free && <p className="mx-1 mt-2.5 text-[13px] text-muted-foreground">{t("extras.foot")}</p>}
  </section>;
}
