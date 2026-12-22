"use client";
/** Harvest-owned composition of the shared tool rows (tool-screen.tsx), no kit code: the person's joined communities as the navigation reference's plain rows. */
import { ToolRow, ToolRows } from "@/components/personal/tool-screen";
import { phoneAppPresentation } from "@/lib/phone-apps";

export function MyCommunitiesRows({ label, rows }: { label: string; rows: readonly { slug: string; name: string; line: string }[] }) {
  return <div className="lg:hidden" data-joined-cards=""><ToolRows label={label}>
    {rows.map((row) => <ToolRow key={row.slug} app={phoneAppPresentation("communities")} title={row.name} subtitle={row.line} href={`/communities/${encodeURIComponent(row.slug)}/home`} />)}
  </ToolRows></div>;
}
