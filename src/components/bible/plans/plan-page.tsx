/** Harvest-owned composition: the shared PhoneRoundButton, shadcn AspectRatio, Avatar, Button and Item; the covers are PlanCover. Notes: docs/ui-sources. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Bookmark, BookmarkCheck, BookOpenText, Share } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PlanCover } from "./plan-cover";
import { PlanRow, planHref, type PlanCard } from "./plan-rows";
import { useSavedPlans } from "./save-plan";
import { useSharePlan } from "./share-plan";
import { firstCharacter } from "@/lib/initials";
import { goUp } from "@/lib/go-up";

export type PlanPagePlan = { title: string; description: string; ministry: string; days: number; cover: string | null; handle: string | null; logo: boolean; readers: number | null };

/** The first words of a long description, cut between words. */
const clip = (text: string) => { const head = text.slice(0, 120); return head.slice(0, Math.max(head.lastIndexOf(" "), 80)).replace(/[\s,.;:]+$/, ""); };
const cell = "flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

export function PlanPage({ planId, plan, signedIn, following, saved: initial, related }: { planId: string; plan: PlanPagePlan | null; signedIn: boolean; following: boolean; saved: boolean; related: PlanCard[] }) {
  const t = useTranslations("ReadingPlans"), router = useRouter();
  const { saved, toggle } = useSavedPlans(initial ? [planId] : [], signedIn);
  const share = useSharePlan(), [open, setOpen] = useState(false);
  const back = () => goUp(router, "/bible/plans");
  const overview = `${planHref(planId)}/overview`, start = `${planHref(planId)}/start`;
  const bar = following ? { href: overview, label: t("continue") } : plan ? { href: signedIn ? start : `/sign-in?next=${encodeURIComponent(start)}`, label: t("start") } : null;
  const long = (plan?.description.length ?? 0) > 140;

  return <div className="mx-auto w-full max-w-2xl lg:max-w-5xl" data-reading-plan="">
    {/* The soft blurred tint of the cover behind the top of the page. */}
    {plan && <div aria-hidden="true" className="pointer-events-none absolute top-0 left-1/2 -z-10 h-96 w-screen -translate-x-1/2 overflow-hidden opacity-45 [mask-image:linear-gradient(to_bottom,black,transparent)] lg:opacity-30">
      <div className="h-full scale-150 blur-3xl"><PlanCover id={planId} title="" cover={plan.cover} /></div>
    </div>}
    <div className="flex items-center justify-between pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 lg:pt-0">
      <PhoneRoundButton label={t("back")} onClick={back}><ArrowLeft aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
      {plan && <PhoneRoundButton label={t("share")} onClick={() => void share(planId, plan.title)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}
    </div>
    {!plan ? <div className="space-y-4">
      <EmptyState icon={BookOpenText} headingLevel={2} title={t("unavailable")} />
      {following && <Button asChild className="min-h-12 w-full rounded-full"><Link href={overview} prefetch={false}>{t("continue")}</Link></Button>}
    </div> : <div className="lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-10">
      <div className="space-y-4 lg:sticky lg:top-24">
        <div className="mx-auto w-[min(72vw,18rem)] lg:w-full"><AspectRatio ratio={1} className="overflow-hidden rounded-3xl shadow-soft"><PlanCover id={planId} title={plan.title} cover={plan.cover} /></AspectRatio></div>
      </div>
      <div className="mt-5 space-y-5 lg:mt-0">
        <div className="space-y-2 text-center lg:text-left">
          <h1 className="text-[26px] leading-tight font-bold tracking-tight text-balance">{plan.title}</h1>
          <Ministry plan={plan} />
        </div>
        <div className="flex divide-x border-y" data-plan-cells="">
          <p className={cell}><span className="text-base font-semibold">{t("days", { count: plan.days })}</span></p>
          <button type="button" className={cell} aria-pressed={saved.has(planId)} onClick={() => void toggle(planId)}>
            {saved.has(planId) ? <BookmarkCheck aria-hidden="true" className="size-5 text-primary" /> : <Bookmark aria-hidden="true" className="size-5" />}{t(saved.has(planId) ? "savedState" : "save")}</button>
          <Link href={`${planHref(planId)}/read?day=1&sample=1`} prefetch={false} className={cell}><BookOpenText aria-hidden="true" className="size-5" />{t("sample")}</Link>
        </div>
        {bar && <Button asChild className="min-h-12 w-full rounded-full text-base max-lg:hidden" data-plan-start-desktop=""><Link href={bar.href} prefetch={false}>{bar.label}</Link></Button>}
        {plan.description && <div>
          <p className="text-[15px] leading-relaxed whitespace-pre-line">{long && !open ? t("clipped", { text: clip(plan.description) }) : `${plan.description} `}
            {/* The word runs on in the line; its tap area reaches 44px without pushing the lines apart. */}
            {long && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="relative font-semibold text-muted-foreground outline-none after:absolute after:-inset-x-3 after:-inset-y-3 focus-visible:underline">{t(open ? "less" : "more")}</button>}
          </p>
        </div>}
        {plan.readers !== null && <p className="text-sm text-muted-foreground" data-plan-readers="">{t("readers", { count: plan.readers })}</p>}
        {related.length > 0 && <section className="space-y-1">
          <h2 className="text-lg font-semibold">{t("related")}</h2>
          <ul>{related.map((item) => <li key={item.id}><PlanRow plan={item} /></li>)}</ul>
        </section>}
      </div>
    </div>}
    {plan && bar && <>
      {/* Room for the fixed button, so the last row can scroll above it. */}
      <div aria-hidden="true" className="h-32 lg:hidden" />
      <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-background via-background via-60% to-transparent px-4 pt-12 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
        <Button asChild className="mx-auto flex min-h-12 w-full max-w-md rounded-full text-base"><Link href={bar.href} prefetch={false}>{bar.label}</Link></Button>
      </div>
    </>}
  </div>;
}

function Ministry({ plan }: { plan: PlanPagePlan }) {
  const t = useTranslations("ReadingPlans");
  const face = <><Avatar className="size-6 border">{plan.handle && plan.logo && <AvatarImage src={`/@${encodeURIComponent(plan.handle)}/photo`} alt="" />}
    <AvatarFallback className="bg-card text-xs">{firstCharacter(plan.ministry).toUpperCase()}</AvatarFallback></Avatar><span className="min-w-0 truncate">{plan.ministry}</span></>;
  const look = "inline-flex min-h-11 max-w-full items-center gap-2 text-sm text-muted-foreground";
  // The ministry's page opens only when it has one.
  return plan.handle ? <Link href={`/@${encodeURIComponent(plan.handle)}`} prefetch={false} aria-label={t("ministryPage", { ministry: plan.ministry })} className={cn(look, "underline-offset-4 outline-none hover:underline focus-visible:underline")}>{face}</Link>
    : <p className={look}>{face}</p>;
}
