"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ellipsis, Plus } from "lucide-react";
import { PhoneRoundButton } from "./create-button";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "./phone-sheet";

/**
 * The list header's ••• as the reference's bottom sheet, titled with the page name: the screen's add first (it runs the list header's own add button, which is
 * hidden on the phone and still the one source of the create dialog), then the screen's other actions as given (saved lists, sort, import and export).
 */
export function PhoneMoreSheet({ title, label, children }: { title: string; /** The button's accessible name. */ label: string; children: React.ReactNode }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  const [add, setAdd] = useState<HTMLElement | null>(null);
  return <PhoneSheet open={open} onOpenChange={(value) => { setOpen(value); setAdd(value ? document.querySelector<HTMLElement>("main [data-phone-list-head] [data-list-add]") : null); }}>
    <PhoneSheetTrigger asChild><PhoneRoundButton plain label={label} className="lg:hidden"><Ellipsis aria-hidden="true" className="size-[21px] stroke-[3]" /></PhoneRoundButton></PhoneSheetTrigger>
    <PhoneSheetContent title={title} closeLabel={t("phoneBack")}>
      <div className="flex flex-col items-stretch [&_[data-button]]:h-[49px] [&_[data-button]]:w-full [&_[data-button]]:justify-start [&_[data-button]]:gap-[13px] [&_[data-button]]:rounded-none [&_[data-button]]:px-0 [&_[data-button]]:text-[15px] [&_[data-button]]:font-normal">
        {add && <button type="button" className={phoneSheetOption} onClick={() => { setOpen(false); add.click(); }}><Plus aria-hidden="true" />{add.getAttribute("aria-label")}</button>}
        {children}
      </div>
    </PhoneSheetContent>
  </PhoneSheet>;
}
