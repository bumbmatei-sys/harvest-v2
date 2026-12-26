"use client";
import { useContext } from "react";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { StaffShellContext } from "@/components/platform/staff-shell-context";
import { Badge } from "@/components/ui/badge";

/**
 * A Harvest staff page (no ministry shell): title, the open-report badge (in-app only, no email) and the staff role. Shared by the staff review pages. Beside the
 * staff side menu only the title row and the content are left: the menu names the place, and no chip names the role (founder, 26 December 2026).
 */
export function StaffPageFrame({ title, skip, role, openBadge, openMarker, children }: { title: string; skip: string; role: string; openBadge: string | null;
  openMarker?: Record<string, string>; children: React.ReactNode }) {
  const badges = <span className="flex flex-wrap items-center gap-2">
    {openBadge && <Badge {...openMarker}>{openBadge}</Badge>}
    <Badge variant="outline">{role}</Badge></span>;
  if (useContext(StaffShellContext)) return <div className="space-y-5"><div className={openBadge ? "flex min-h-11 flex-wrap items-center justify-end gap-3" : "max-lg:contents lg:flex lg:min-h-11 lg:items-center"}><h1 className="min-w-0 flex-1 text-[27px] font-bold tracking-tight max-lg:sr-only">{title}</h1>{openBadge && <Badge {...openMarker}>{openBadge}</Badge>}</div>{children}</div>;
  return <div className="min-h-dvh bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{skip}</a>
    <header className="border-b">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 lg:px-6">
        <HarvestLogo className="size-6 text-foreground" />
        {badges}
      </div>
    </header>
    <main id="main-content" tabIndex={-1} className="space-y-6 px-4 py-6 outline-none lg:px-6">
      <h1 className="text-page-title font-semibold tracking-tight">{title}</h1>
      {children}
    </main>
  </div>;
}
