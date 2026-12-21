"use client";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight, Search } from "lucide-react";
import { ChipRow, type Chip } from "@/components/discover/discover-chips";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { AppTile } from "@/components/phone-nav/app-dock";
import { phoneAppPresentation } from "@/lib/phone-apps";

export type PersonalRow = { id: string; /** Extra attributes for the row element (screens keep their own test hooks). */ data?: Record<string, string>; title: string; subtitle: string; /** Opens a link, or (with `onOpen`) the screen's own sheet. */ href?: string; onOpen?: () => void; /** What the search matches besides the title. */ keywords?: string };

/**
 * The personal app's list screens, as the navigation reference draws them: a filled search field, then rows of an app tile, the title, a one-line subtitle and a chevron.
 * The screens keep their own data and their own empty state (`empty`); this draws the search and the rows. Phones only (the desktop pages keep their own layout).
 */
export function PersonalRowList({ rows, app, placeholder, searchLabel, empty, noMatch, chips }: { rows: readonly PersonalRow[]; /** Filter chips the screen owns: it passes the rows already filtered by the open chip. */ chips?: { label: string; chips: Chip[] }; /** The app whose tile the rows wear (an id of the one app-colour map: events, notes, library ...). */ app: string; placeholder: string; searchLabel: string; empty: ReactNode; noMatch: ReactNode }) {
  const [query, setQuery] = useState(""), { icon, tone } = phoneAppPresentation(app);
  const shown = useMemo(() => {
    const wanted = query.trim().toLocaleLowerCase();
    return wanted ? rows.filter((row) => `${row.title} ${row.keywords ?? ""}`.toLocaleLowerCase().includes(wanted)) : rows;
  }, [rows, query]);
  const row = (item: PersonalRow) => <>
    <AppTile app={{ icon, tone }} className="size-9 rounded-[10px]" />
    <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-medium">{item.title}</span><span className="block truncate text-xs text-[var(--hv-count)]">{item.subtitle}</span></span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-count)]" />
  </>;
  const rowClass = "flex min-h-14 w-full items-center gap-3 rounded-[12px] px-1 py-2 text-left outline-none hover:bg-[var(--hv-icon-hover)] focus-visible:ring-[3px] focus-visible:ring-ring/50";
  return <div data-personal-rows="" className="space-y-3">
    {rows.length > 0 && <InputGroup className="min-h-11 w-full rounded-[12px] border-0 bg-[var(--hv-search-fill,var(--muted))]">
      <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      <InputGroupInput type="search" className="h-11" aria-label={searchLabel} placeholder={placeholder} value={query} onChange={(event) => setQuery(event.target.value)} />
    </InputGroup>}
    {chips && <ChipRow label={chips.label} labelHidden chips={chips.chips} />}
    {rows.length === 0 ? empty : shown.length === 0 ? <div role="status">{noMatch}</div> : <ul>
      {shown.map((item) => <li key={item.id}>{item.onOpen
        ? <button type="button" onClick={item.onOpen} {...item.data} data-personal-row={item.id} className={rowClass}>{row(item)}</button>
        : <Link href={item.href ?? "#"} prefetch={false} {...item.data} data-personal-row={item.id} className={rowClass}>{row(item)}</Link>}</li>)}
    </ul>}
  </div>;
}
