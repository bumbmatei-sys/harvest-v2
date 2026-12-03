/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { NavItem } from "@/lib/navigation";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { PhoneCreateButton } from "./create-button";

/** The + button and its bottom sheet: two columns of things this viewer can create, each opening the existing create page. */
export function PhoneCreateMenu({ actions }: { actions: NavItem[] }) {
  const t = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  if (!actions.length) return null;
  return <Sheet open={open} onOpenChange={setOpen}>
    <SheetTrigger asChild><PhoneCreateButton label={t("phoneCreate")} /></SheetTrigger>
    <SheetContent side="bottom" aria-describedby={undefined} data-phone-create-menu>
      <SheetHeader><SheetTitle>{t("phoneCreate")}</SheetTitle></SheetHeader>
      <ul className="grid grid-cols-2 gap-3 px-4 pb-4">
        {actions.map(({ id, href, label, icon: Icon }) => <li key={id}>
          <Link href={href} onClick={() => setOpen(false)}
            className="flex h-20 w-full flex-col items-center justify-center gap-1.5 rounded-lg border bg-card text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Icon aria-hidden="true" className="size-5 text-muted-foreground" />{t(label)}
          </Link>
        </li>)}
      </ul>
    </SheetContent>
  </Sheet>;
}
