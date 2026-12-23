"use client";
import { useTranslations } from "next-intl";
import { XIcon } from "lucide-react";

/** The round close button of the phone sheets (PhoneSheetContent's look), for a PhoneDrawer's trailing place. */
export function DrawerClose({ onClose }: { onClose: () => void }) {
  const t = useTranslations("ComponentsPhoneDrawer");
  return <button type="button" aria-label={t("close")} data-sheet-dismiss="" onClick={onClose}
    className="relative flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <span className="grid size-[34px] place-items-center rounded-full bg-[var(--hv-close)] hover:bg-[var(--hv-icon-hover)]"><XIcon aria-hidden="true" className="size-5 stroke-[1.75]" /></span>
  </button>;
}
