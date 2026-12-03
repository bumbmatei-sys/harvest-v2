/** Derived from Shadcn UI Kit item tabs7 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { sectionAccent, sectionAccentClasses, type PhoneTab } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** The open tab's sections as rounded pills under the header (phones only); each pill opens its section's first page. */
export function PhoneSectionPills({ tab }: { tab: PhoneTab }) {
  const t = useTranslations("ComponentsAppShell");
  if (tab.sections.length < 2) return null;
  // One rounded bar like the prototype's top row: compact 32px pills, each inside a 44px tap area. Pills keep their natural width,
  // so short rows fill the bar and long rows (four sections on a small phone) scroll sideways instead of squeezing the labels.
  return <nav aria-label={t("phoneSections")} data-phone-sections className="px-4 pt-2 pb-1 lg:hidden">
    <ul className="flex gap-0.5 overflow-x-auto rounded-full bg-muted px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tab.sections.map((section, index) => <li key={section.id} className="flex-[1_0_auto]">
        <Link href={section.href} aria-current={section.active ? "page" : undefined}
          className="group flex h-11 w-full items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className={cn("inline-flex h-8 w-full items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors",
            section.active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground group-hover:text-foreground")}>
            {section.icon && <section.icon aria-hidden="true" className={cn("size-3.5 shrink-0", sectionAccentClasses[sectionAccent(index)].icon)} />}{t(section.label)}
          </span>
        </Link>
      </li>)}
    </ul>
  </nav>;
}
