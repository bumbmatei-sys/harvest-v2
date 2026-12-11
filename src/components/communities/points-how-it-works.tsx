"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { PhoneDrawer } from "@/components/phone-drawer";
import { cn } from "@/lib/utils";

/**
 * Phone only: the "How points work" row of the level card, which opens points per action, the level ladder and the leaderboard switch as a
 * full-screen sheet (the shared drawer1 PhoneDrawer, size full), so the leaderboard starts on the first screen.
 */
export function PointsHowItWorks({ children, className }: { children: React.ReactNode; className?: string }) {
  const t = useTranslations("CommunityPoints"), [open, setOpen] = useState(false);
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog"
      className={cn("hover:bg-muted/50 focus-visible:ring-ring/50 flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm font-medium outline-none focus-visible:ring-[3px]", className)}>
      {t("howItWorks")}<ChevronRight aria-hidden="true" className="text-muted-foreground size-4" />
    </button>
    <PhoneDrawer open={open} onOpenChange={setOpen} title={t("howItWorks")} size="full" bodyClassName="flex flex-col gap-5 p-4" data-testid="points-how-it-works">{children}</PhoneDrawer>
  </>;
}
