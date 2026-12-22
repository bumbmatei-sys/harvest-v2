/** Harvest-owned composition, no kit code of its own: a form in the shared phone drawer (PhoneSheet) below 1024px and the shared Dialog from there. */
"use client";
import { useTranslations } from "next-intl";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function FormFrame({ open, onOpenChange, title, className, children, ...data }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; className?: string; children: React.ReactNode; [key: `data-${string}`]: string;
}) {
  const phone = useMediaQuery("(max-width: 1023.98px)"), t = useTranslations("Volunteers");
  if (phone) return <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent title={title} closeLabel={t("form.cancel")} className="overflow-y-auto" {...data}>{children}</PhoneSheetContent>
  </PhoneSheet>;
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className={cn("max-h-[90dvh] overflow-y-auto", className)} {...data}>
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      {children}
    </DialogContent>
  </Dialog>;
}
