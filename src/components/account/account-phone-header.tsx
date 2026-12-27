/** Harvest-owned composition, no kit code of its own: the bar is PhoneDetailHeader (button-group15's round back button, approved 2026-12-01). FA-4, founder approval 11–12 Dec 2026. Notes: docs/ui-sources.md. */
"use client";
import { useRouter } from "next/navigation";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { goUp } from "@/lib/go-up";

/**
 * The top bar of a free-app account screen on phones (FA-4; prototype personal-account.js `screenHeader`): the round back button, the screen's name in
 * the middle and one optional action. Back goes up to `backHref` (src/lib/go-up.ts). Hidden from 1024px, where the
 * page keeps its desktop layout.
 */
export function AccountPhoneHeader({ title, backHref, backLabel, action }: { title: string; backHref: string; backLabel: string; action?: React.ReactNode }) {
  const router = useRouter();
  const back = () => goUp(router, backHref);
  return <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden" data-account-phone-header="">
    <PhoneDetailHeader title={title} backLabel={backLabel} onBack={back} action={action} testId="account-phone-header" />
  </div>;
}
