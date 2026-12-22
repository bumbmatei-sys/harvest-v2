/** Harvest-owned composition, no kit code of its own: the bar is PhoneDetailHeader (button-group15's round back button, approved 2026-12-01). FA-4, founder approval 11–12 Dec 2026. Notes: docs/ui-sources.md. */
"use client";
import { useRouter } from "next/navigation";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";

/**
 * The top bar of a free-app account screen on phones (FA-4; prototype personal-account.js `screenHeader`): the round back button, the screen's name in
 * the middle and one optional action. Back returns to the page the person came from inside Harvest, else to `backHref`. Hidden from 1024px, where the
 * page keeps its desktop layout.
 */
export function AccountPhoneHeader({ title, backHref, backLabel, action }: { title: string; backHref: string; backLabel: string; action?: React.ReactNode }) {
  const router = useRouter();
  function back() {
    // Same page host as the referrer (a link inside Harvest), compared as text: no origin configuration is read here.
    const inside = document.referrer.startsWith(`${window.location.protocol}//${window.location.host}/`) && window.history.length > 1;
    if (inside) router.back(); else router.push(backHref);
  }
  return <div className="phone-header-curve -mx-4 max-lg:sticky max-lg:top-0 max-lg:z-20 lg:hidden" data-account-phone-header="">
    <PhoneDetailHeader title={title} backLabel={backLabel} onBack={back} action={action} testId="account-phone-header" />
  </div>;
}
