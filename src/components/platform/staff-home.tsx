"use client";
import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

const never = () => () => {};
/** The picture at the top of the team's Home, with the greeting for the reader's own time of day. */
export function StaffHero({ name, waiting }: { name: string; waiting: number }) {
  const t = useTranslations("StaffScreens.home");
  const hour = useSyncExternalStore(never, () => new Date().getHours(), () => 12);
  const greeting = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
  return <div className="relative h-44 overflow-hidden rounded-3xl bg-muted shadow-soft lg:h-[200px]" data-staff-hero="">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/onboarding/plan-pro.webp" alt="" className="absolute inset-0 size-full object-cover lg:hidden" />
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/onboarding/plan-max.webp" alt="" className="absolute inset-0 hidden size-full object-cover object-[50%_62%] lg:block" />
    <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,transparent_10%,color-mix(in_srgb,black_72%,transparent))]" />
    <div className="absolute inset-x-5 bottom-4 text-[var(--hv-tile-fg)]">
      <h2 className="text-[25px] leading-tight font-bold tracking-tight lg:text-[29px]">{t(greeting, { name })}</h2>
      <p className="mt-0.5 text-[15.5px]">{t("waitingLine", { count: waiting })}</p>
    </div>
  </div>;
}
