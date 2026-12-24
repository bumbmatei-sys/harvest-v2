"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, Check, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { wishPlans, type WishPlan } from "@/lib/onboarding-store";
import { planCatalog, planIds, type MeterId, type PlanId } from "@/lib/plan-catalog";
import { REDUCED_MOTION_QUERY } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** The founder's approved pictures (docs/design/reference/onboarding-new/plan-page), 1200 by 600. Decorative. */
function Picture({ id }: { id: PlanId }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small local file with a fixed size.
  return <img src={`/onboarding/plan-${id === "organization" ? "max" : id}.webp`} alt="" width={1200} height={600} />;
}

const isWish = (id: PlanId): id is WishPlan => (wishPlans as readonly PlanId[]).includes(id);

/** Each plan's lines as drawn; every figure comes from the plan catalog. */
function useLines() {
  const t = useTranslations("Onboarding.plan"), plans = useTranslations("Plans");
  return (id: PlanId) => {
    const { limits, features } = planCatalog[id], n = (meter: MeterId) => Number(limits[meter]);
    const size = limits.storageBytes === "unlimited" ? "" : n("storageBytes") >= 1e9 ? plans("units.gb", { value: n("storageBytes") / 1e9 }) : plans("units.mb", { value: n("storageBytes") / 1e6 });
    const files = t("files", { size }), social = () => t("social", { accounts: n("socialAccounts"), automations: n("automations") });
    const communities = () => limits.communities === "unlimited" ? t("communitiesUnlimited", { members: n("communityMembers") }) : t("communities", { count: n("communities"), members: n("communityMembers") });
    if (id === "free") return [t("freeBasics", { admins: n("seats"), people: n("contacts"), tasks: n("tasks") }), t("freeOne", { count: n("activeProjects") }), communities(), t("freeGiving"), files];
    return [
      features.multiCampus ? t("campusAdmins", { count: n("seats") }) : features.customRoles ? t("rolesAdmins", { count: n("seats") }) : t("admins", { count: n("seats") }),
      t("unlimited"),
      limits.activeEvents === "unlimited" ? t("contentUnlimited") : t("content", { count: n("activeEvents") }),
      communities(), t("newsletter", { count: n("newsletterSends") }), social(), files,
    ];
  };
}

/**
 * The plan page. A computer shows the four plans side by side; a phone shows one open at a time and the others as rows, in plan order. Free is the chosen
 * plan and the only one that can be started.
 */
export function PlanCards({ wish, onWish }: { wish?: WishPlan; onWish: (plan?: WishPlan) => void }) {
  const t = useTranslations("Onboarding.plan"), plans = useTranslations("Plans"), lines = useLines();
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
  const list = (id: PlanId) => <ul className="ob-ticks">{lines(id).map((line) => <li key={line}><Check aria-hidden="true" />{line}</li>)}</ul>;
  return <>
    <ul className="ob-plan-list">{planIds.map((id) => <li key={id} ref={open === id ? opened : undefined} data-plan={id} data-open={open === id || undefined}>
      <button type="button" aria-expanded={open === id} aria-controls={`ob-plan-${id}`} onClick={() => { tapped.current = true; setOpen(id); }}>
        <Picture id={id} />
        <span className="ob-plan-name"><b>{plans(`names.${id}`)}</b><small>{t(`for.${id}`)}</small></span>
        {status(id)}<ChevronDown aria-hidden="true" />
      </button>
      <div id={`ob-plan-${id}`} className="ob-plan-panel" inert={open !== id}><div>{list(id)}
        {/* One plan per ministry is remembered; it is saved when the ministry is made. */}
        {isWish(id) && <Button type="button" variant="secondary" className="ob-wish" aria-pressed={wish === id} onClick={() => onWish(wish === id ? undefined : id)}>
          {wish === id ? <Check aria-hidden="true" /> : <Bell aria-hidden="true" />}{t(wish === id ? "wished" : "wish")}</Button>}
      </div></div>
    </li>)}</ul>
    <ul className="ob-plan-grid">{planIds.map((id) => <li key={id} data-plan={id} className={cn("ob-card", id === "free" && "ob-free")}>
      <Picture id={id} />
      <div><span className="ob-plan-head"><b>{plans(`names.${id}`)}</b>{status(id)}</span><small>{t(`for.${id}`)}</small>{list(id)}</div>
    </li>)}</ul>
  </>;
}
