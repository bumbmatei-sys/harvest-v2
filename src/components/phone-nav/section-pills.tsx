/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { PhoneTab } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** The open tab's sections as rounded pills in the middle of the phone header (phones only); each pill opens its section's first page. */
export function PhoneSectionPills({ tab }: { tab: PhoneTab }) {
  const t = useTranslations("ComponentsAppShell");
  if (!tab.sections.length) return null;
  // The prototype's top pill (.hv-primary, founder 3 Dec 2026: "match the prototype exactly"): a 40px bar with 4px padding and a 1px inset control
  // border; text-only, equal-width 32px segments (5px 10px, 12px medium, radius 25px), the open one on the control selection fill with a 1px inset
  // ring. Each segment keeps a 44px tap area through an invisible extension (::after, 6px above and below). Under 370px: 5px 7px and 11px text.
  return <nav aria-label={t("phoneSections")} data-phone-sections className="min-w-0 flex-1 lg:hidden">
    <ul className="flex rounded-[30px] bg-control p-1 shadow-[inset_0_0_0_1px_var(--control-border)]">
      {tab.sections.map((section) => <li key={section.id} className="min-w-0 flex-1 basis-0">
        <Link href={section.href} aria-current={section.active ? "page" : undefined} data-phone-section-segment=""
          className={cn("relative flex min-h-8 w-full items-center justify-center overflow-visible whitespace-nowrap rounded-[25px] px-2.5 py-[5px] text-xs font-medium outline-none transition-colors after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50 max-[369.98px]:px-[7px] max-[369.98px]:text-[11px]",
            section.active ? "bg-control-selected text-control-foreground shadow-[inset_0_0_0_1px_var(--control-ring)]" : "text-control-muted hover:text-control-foreground")}>
          <span className="truncate">{t(section.label)}</span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}
