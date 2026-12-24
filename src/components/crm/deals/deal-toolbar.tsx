"use client";
import { usePathname, useRouter } from "next/navigation";
import { rememberQuery } from "@/lib/remembered-view";
import { useEffect, useTransition } from "react";
import { dealQueryParams, type DealQuery } from "@/lib/crm-deals";
import { DealFilters } from "./deal-filters";

/** URL-backed board and list state: every change is one navigation. */
export function DealToolbar({ query, stages, members, attention, switcher }: { switcher?: React.ReactNode; query: DealQuery; stages: { id: string; name: string }[]; members: { id: string; name: string }[]; attention: number }) {
  const router = useRouter(), pathname = usePathname();
  const [pending, startTransition] = useTransition();
  // Kept for "Back to pipeline" on a deal.
  useEffect(() => { try { rememberQuery(window.sessionStorage, pathname, window.location.search); } catch { /* storage is a convenience only */ } });
  function navigate(next: Partial<DealQuery>) {
    const value = dealQueryParams({ ...query, page: 1, ...next }).toString();
    startTransition(() => router.push(value ? `${pathname}?${value}` : pathname));
  }
  return <DealFilters query={query} stages={stages} members={members} attention={attention} switcher={switcher} navigate={navigate} busy={pending} />;
}
