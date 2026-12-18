"use client";
import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IntentLink } from "@/components/intent-link";
import type { NavItem } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/**
 * A section's other pages from the page title (unified menu, founder decision 18 Dec 2026, replacing the in-screen tab row so the phone keeps two
 * persistent layers): the title reads the current page with a chevron ("People ▾"); the shared dropdown menu lists the section's pages with the
 * current one checked, and choosing one opens it (whose title shows the same menu). A section with one page shows its name with no chevron. Built
 * from the shared shadcn DropdownMenu (the menu "All people" and the dashboard menus already use); labels arrive translated.
 */
export type SectionPage = Omit<NavItem, "label" | "icon"> & { label: string };
export function SectionPageMenu({ pages, fallback, className, onNavigate }: { pages: readonly SectionPage[]; /** Shown when no page of the section is the open one (a detail page). */ fallback: string; className?: string; onNavigate?: () => void }) {
  const t = useTranslations("ComponentsAppShell");
  const current = pages.find((page) => page.active);
  const text = current?.label ?? fallback;
  if (pages.length < 2) return <span className={className}>{text}</span>;
  return <DropdownMenu modal={false}>
    <DropdownMenuTrigger asChild>
      <button type="button" data-section-page-menu="" aria-label={t("navChoosePage", { page: text })} className={cn("inline-flex min-h-11 items-center gap-1 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0", className)}>
        <span className="truncate">{text}</span><ChevronDown aria-hidden="true" className="size-4 shrink-0 opacity-70" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="start" className="min-w-48 rounded-[12px]">
      {pages.map((page) => <DropdownMenuItem key={page.id} asChild className="min-h-11 gap-2.5 lg:min-h-0">
        <IntentLink href={page.href} aria-current={page.active ? "page" : undefined} onClick={onNavigate}><span className="flex-1">{page.label}</span>{page.active && <Check aria-hidden="true" className="size-4" />}</IntentLink>
      </DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
