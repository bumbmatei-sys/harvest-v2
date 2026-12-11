"use client";
import { Compass, LibraryBig, ListChecks, PenLine, UsersRound } from "lucide-react";
import { PillRow } from "./page-pills";

/**
 * Page views as the shared pill row (PillRow, scroll-shadow11), for server pages: a server page cannot hand an icon component to a client one, so the
 * views name their icon. Ministry Discover (Browse | Your listings), Products and Courses (Created | Purchased), Communities (Created | Joined); founder,
 * 6 Dec 2026. Desktop only: phones keep their own menus unchanged.
 */
const icons = { browse: Compass, listings: ListChecks, created: PenLine, purchased: LibraryBig, joined: UsersRound } as const;
export type ViewPillId = keyof typeof icons;
export type ViewPill = { id: ViewPillId; href: string; label: string; active: boolean };
export function ViewPills({ id, label, items }: { id: string; label: string; items: readonly ViewPill[] }) {
  return <PillRow id={id} label={label} className="w-fit max-w-full max-lg:hidden" items={items.map((item) => ({ ...item, icon: icons[item.id] }))} />;
}
