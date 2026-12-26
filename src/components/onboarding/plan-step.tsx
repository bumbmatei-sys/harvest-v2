"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, Check, ChevronDown, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePlanLines, useSoonLine } from "@/components/plan/plan-lines";
import { IntervalSwitch, usePlanPrice } from "@/components/plan/plan-price";
import { planIds, recommendedPlan, type BillingInterval, type PlanId, paidPlanIds, type PaidPlanId } from "@/lib/plan-catalog";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The founder's approved pictures (docs/design/reference/onboarding-new/plan-page), 1200 by 600. Decorative. */
function Picture({ id }: { id: PlanId }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small local file with a fixed size.
  return <img src={`/onboarding/plan-${id === "organization" ? "max" : id}.webp`} alt="" width={1200} height={600} />;
}

const isWish = (id: PlanId): id is PaidPlanId => (paidPlanIds as readonly PlanId[]).includes(id);

/**
 * The plan page. A computer shows the four plans side by side; a phone shows one open at a time and the others as rows, in plan order. Prices are shown,
 * never charged: Free is the chosen plan and the only one that can be started.
 */
export function PlanCards({ wish, onWish, interval, onInterval }: { wish?: PaidPlanId; onWish: (plan?: PaidPlanId) => void; interval: BillingInterval; onInterval: (interval: BillingInterval) => void }) {
  const t = useTranslations("Plans.for"), plans = useTranslations("Plans"), lines = usePlanLines(), price = usePlanPrice(interval);
  const soon = useSoonLine();
  const [open, setOpen] = useState<PlanId>("free");
  const opened = useRef<HTMLLIElement>(null), tapped = useRef(false);
  // The opened card comes into view above the docked button once it has its height.
  useEffect(() => {
    if (!tapped.current) return;
    const still = window.matchMedia(REDUCED_MOTION_QUERY).matches;
    const timer = setTimeout(() => opened.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }), still ? 0 : 260);
    return () => clearTimeout(timer);
  }, [open]);
  const status = (id: PlanId) => id === "free" ? <span className="ob-dot" aria-hidden="true" /> : <em>{plans("comingSoon")}</em>;
  const recommended = (id: PlanId) => id === recommendedPlan && <span className="ob-rec">{plans("recommended")}</span>;
  const amount = (id: PlanId) => {
    const shown = price(id);
    return <span className="ob-price"><b>{shown.amount}</b> <span>{shown.unit}</span><i>{shown.note}</i></span>;
  };
  const list = (id: PlanId) => <ul className="ob-ticks">{lines(id).map((line) => soon(line) ? <li key={line} data-soon=""><Clock aria-hidden="true" />{line}</li> : <li key={line}><Check aria-hidden="true" />{line}</li>)}</ul>;
  /* One plan per ministry is remembered; it is saved when the ministry is made. */
  const tell = (id: PlanId) => isWish(id) && <Button type="button" variant="secondary" className="ob-wish" aria-pressed={wish === id} onClick={() => onWish(wish === id ? undefined : id)}>
    {wish === id ? <Check aria-hidden="true" /> : <Bell aria-hidden="true" />}{plans(wish === id ? "wished" : "wish")}</Button>;
  return <>
    <IntervalSwitch value={interval} onChange={onInterval} className="ob-interval" />
    <ul className="ob-plan-list">{planIds.map((id) => <li key={id} ref={open === id ? opened : undefined} data-plan={id} data-open={open === id || undefined} data-best={id === recommendedPlan || undefined}>
      <button type="button" aria-expanded={open === id} aria-controls={`ob-plan-${id}`} onClick={() => { tapped.current = true; setOpen(id); }}>
        <Picture id={id} />
        <span className="ob-plan-name"><b>{plans(`names.${id}`)}{recommended(id)}</b>
          <small className="ob-plan-line">{t(id)}</small>
          <small className="ob-plan-cost"><strong>{price(id).amount}</strong> {price(id).unit}{id !== "free" && interval === "year" && <span>{price(id).note}</span>}</small></span>
        {status(id)}<ChevronDown aria-hidden="true" />
      </button>
      <div id={`ob-plan-${id}`} className="ob-plan-panel" inert={open !== id}><div>{amount(id)}{list(id)}{tell(id)}</div></div>
    </li>)}</ul>
    <ul className="ob-plan-grid">{planIds.map((id) => <li key={id} data-plan={id} data-best={id === recommendedPlan || undefined} className={cn("ob-card", id === "free" && "ob-free")}>
      <Picture id={id} />{recommended(id)}
      <div><span className="ob-plan-head"><b>{plans(`names.${id}`)}</b>{status(id)}</span><small>{t(id)}</small>{amount(id)}{list(id)}{tell(id)}</div>
    </li>)}</ul>
  </>;
}
