"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/use-media-query";

/** The level ring card itself opens the community's levels: a full-screen sheet on a phone (the shared PhoneDrawer), a window on a computer. */
export function PointsHowItWorks({ face, children }: { /** What the button shows: the drawn level card. */ face: React.ReactNode; children: React.ReactNode }) {
  const t = useTranslations("CommunityPoints"), [open, setOpen] = useState(false), phone = useMediaQuery("(max-width: 767.98px)");
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={t("howItWorks")} data-level-open=""
      className="focus-visible:ring-ring/50 block w-full rounded-[18px] text-left outline-none focus-visible:ring-[3px]">{face}</button>
    {phone ? <PhoneDrawer open={open} onOpenChange={setOpen} title={t("howItWorks")} size="full" bodyClassName="flex flex-col gap-5 p-4" data-testid="points-how-it-works">{children}</PhoneDrawer>
      : <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md" aria-describedby={undefined} data-testid="points-how-it-works">
          <DialogHeader><DialogTitle>{t("howItWorks")}</DialogTitle></DialogHeader>
          {children}
        </DialogContent>
      </Dialog>}
  </>;
}
