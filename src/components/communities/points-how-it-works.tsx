"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PhoneDrawer } from "@/components/phone-drawer";

/** Phone only: the level ring card itself opens the community's levels as a full-screen sheet (the shared drawer1 PhoneDrawer, size full). */
export function PointsHowItWorks({ face, children }: { /** What the button shows: the drawn level card. */ face: React.ReactNode; children: React.ReactNode }) {
  const t = useTranslations("CommunityPoints"), [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={t("howItWorks")} data-level-open=""
      className="focus-visible:ring-ring/50 block w-full rounded-[18px] text-left outline-none focus-visible:ring-[3px]">{face}</button>
    <PhoneDrawer open={open} onOpenChange={setOpen} title={t("howItWorks")} size="full" bodyClassName="flex flex-col gap-5 p-4" data-testid="points-how-it-works">{children}</PhoneDrawer>
  </>;
}
