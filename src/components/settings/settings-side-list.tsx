/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): app/dashboard/(auth)/pages/settings/components/sidebar-nav.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Church } from "lucide-react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { SettingsShell } from "@/components/settings/settings-host";
import { useRootRows } from "@/components/settings/settings-home";
import type { SettingsContext, SettingsSection } from "@/lib/settings-sections";
import { cn } from "@/lib/utils";

/** A plain click on a link that leaves the pop-up goes through the unsaved-changes question first; a new tab or window does not leave. */
export function followLink(href: string, onFollow: (href: string) => void) {
  return (event: React.MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); onFollow(href);
  };
}

/** The key a row of the list opens, or null for a row that leaves the pop-up or acts at once. */
export const rowKey = (row: { id: string; soon?: true; open?: string; href?: string; run?: () => void }) => row.soon ? `help/soon/${row.id}` : row.open ?? null;

const line = "flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-start text-sm font-medium outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-9";
const quiet = "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground";
/** The open row takes the same darker fill as the open item in the app's own side menu. */
const on = "bg-sidebar-accent text-sidebar-accent-foreground";

/**
 * The desktop side list: the phone Settings list's own rows, grouped and in its order, so nothing is one level deeper on a wide screen. The arrow keys,
 * Home and End move between the rows that open here and open them, with one tab stop for the whole list.
 */
export function SettingsSideList({ sections, view, shell, current, onSelect, onFollow }: { sections: readonly SettingsSection[]; view: SettingsContext; shell: SettingsShell; /** `section`, `section/screen` or `help/soon/<id>`. */ current: string | null; onSelect: (key: string) => void; onFollow: (href: string) => void }) {
  const t = useTranslations("SettingsDialog");
  const root = useRootRows({ sections, view, shell, hints: false }), list = useRef<HTMLElement>(null), [leaving, setLeaving] = useState(false);
  // A church also has its profile here, under Ministry details; on a phone it is a row inside that screen.
  const own = shell.audience !== "church" ? root.groups : root.groups.map((group) => ({ ...group, rows: group.rows.flatMap((row) => row.id === "ministry" ? [row, { id: "church", icon: Church, label: t("screens.ministry/church"), open: "ministry/church" }] : [row]) }));
  // Appearance stays one click from the account menu: the ministry's list, which opens first, ends with it under Personal.
  const personal = useRootRows({ sections, view: "personal", shell, hints: false }), appearance = personal.groups.flatMap((group) => group.rows).filter((row) => row.id === "appearance");
  const groups = view === "ministry" && appearance.length ? [...own, { id: "yours", label: t("views.personal"), rows: appearance }] : own;
  const keys = groups.flatMap((group) => group.rows).map(rowKey).filter((key): key is string => key !== null);
  // A screen without its own row keeps its section's row marked.
  const marked = current === null ? null : keys.includes(current) ? current : keys.find((key) => key === current.split("/")[0]) ?? null;
  const stop = marked ?? keys[0];
  useEffect(() => { list.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }); }, [marked]);
  function onKeyDown(event: React.KeyboardEvent<HTMLElement>) {
    const moves: Record<string, number | "first" | "last"> = { ArrowDown: 1, ArrowUp: -1, Home: "first", End: "last" };
    const move = moves[event.key];
    if (move === undefined) return;
    const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("button[data-section]") ?? []), at = buttons.findIndex((button) => button === document.activeElement);
    if (at < 0) return;
    event.preventDefault();
    const next = move === "first" ? 0 : move === "last" ? buttons.length - 1 : (at + move + buttons.length) % buttons.length;
    buttons[next]?.focus(); onSelect(buttons[next].dataset.section!);
  }
  return <nav ref={list} aria-label={t("sections")} onKeyDown={onKeyDown} className="min-h-0 overflow-y-auto px-2 pb-2 pt-1 md:px-3 md:py-3">
    <ul className="m-0 flex list-none flex-col gap-4 p-0">
      {groups.map((group) => <li key={group.id}>
        <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {group.rows.map((row) => {
            const key = rowKey(row), inside = <><row.icon className="size-4 shrink-0" aria-hidden="true" /><span className="min-w-0 truncate">{row.id === "locations" ? t("rootRows.locationsShort") : row.label}</span></>;
            return <li key={row.id}>
              {key !== null ? <button type="button" data-section={key} tabIndex={key === stop ? 0 : -1} aria-current={key === marked ? "page" : undefined} onClick={() => onSelect(key)} className={cn(line, key === marked ? on : quiet)}>{inside}</button>
                : "href" in row ? <Link href={row.href} prefetch={false} onClick={followLink(row.href, onFollow)} className={cn(line, quiet)}>{inside}</Link>
                  : <button type="button" disabled={shell.signingOut} onClick={() => setLeaving(true)} className={cn(line, quiet)}>{inside}</button>}
            </li>;
          })}
        </ul>
      </li>)}
    </ul>
    <ConfirmDialog tone="neutral" open={leaving} onOpenChange={setLeaving} title={t("home.signOutTitle")} description={t("home.signOutBody")} cancelLabel={t("home.cancel")} confirmLabel={t("home.signOut")}
      onConfirm={() => { setLeaving(false); shell.onSignOut?.(); }} />
  </nav>;
}
