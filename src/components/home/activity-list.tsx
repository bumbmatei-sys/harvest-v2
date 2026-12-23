"use client";
import { Badge } from "@/components/ui/badge";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { phoneAppPresentation } from "@/lib/phone-apps";

export type ActivityListRow = { id: string; kind: string; app: string; title: string; meta: string; href?: string; /** The "New" label, on a row not yet read. */ unread?: string };

/** The personal Activity list like the other phone lists: flat rows, each kind in its app's coloured tile (the app id crosses from the server page, the icon stays here). */
export function ActivityList({ label, rows }: { label: string; rows: readonly ActivityListRow[] }) {
  return <PhoneItemList flat label={label} className="[&_[data-slot=item]]:px-0" items={rows.map((row) => ({ id: row.id, icon: <AppTile app={phoneAppPresentation(row.app)} />, bareIcon: true,
    title: row.title, meta: row.meta, ...(row.unread ? { badge: <Badge>{row.unread}</Badge> } : {}), data: { "data-activity-row": row.kind }, ...(row.href ? { href: row.href } : {}) }))} />;
}
