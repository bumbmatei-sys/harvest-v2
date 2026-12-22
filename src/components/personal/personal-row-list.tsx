"use client";
import { useMemo, useState, type ReactNode } from "react";
import { ChipRow, type Chip } from "@/components/discover/discover-chips";
import { ToolRow, ToolRows, ToolScreen } from "@/components/personal/tool-screen";
import type { PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import { phoneAppPresentation } from "@/lib/phone-apps";

export type PersonalRow = { id: string; /** Extra attributes for the row element (screens keep their own test hooks). */ data?: Record<string, string>; title: string; subtitle: string; /** Opens a link, or (with `onOpen`) the screen's own sheet. */ href?: string; onOpen?: () => void; /** What the search matches besides the title. */ keywords?: string; /** Changed lately: what the Recent chip keeps. */ recent?: boolean };

/**
 * The personal app's list screens, as the navigation reference draws them: the search and ••• in the header band, the screen's filter chips, then rows of an app tile,
 * the title, a one-line subtitle and a chevron. The screens keep their own data and their own empty state (`empty`). Phones only (the desktop pages keep their own layout).
 */
export function PersonalRowList({ rows, app, title, placeholder, searchLabel, empty, noMatch, chips, more, recentChips }: { rows: readonly PersonalRow[]; /** Filter chips the screen owns: it passes the rows already filtered by the open chip. */ chips?: { label: string; chips: Chip[] }; /** The app whose tile the rows wear (an id of the one app-colour map: events, notes, library ...). */ app: string; /** The screen's name, for the ••• sheet and the list. */ title: string; placeholder: string; searchLabel: string; empty: ReactNode; noMatch: ReactNode; more?: readonly PhoneAction[]; /** Adds All and Recent chips over the rows marked `recent`. */ recentChips?: { label: string; all: string; recent: string } }) {
  const [query, setQuery] = useState(""), [onlyRecent, setOnlyRecent] = useState(false), presentation = phoneAppPresentation(app);
  const shown = useMemo(() => {
    const wanted = query.trim().toLocaleLowerCase();
    return rows.filter((row) => (!onlyRecent || row.recent) && (!wanted || `${row.title} ${row.keywords ?? ""}`.toLocaleLowerCase().includes(wanted)));
  }, [rows, query, onlyRecent]);
  return <div data-personal-rows="">
    <ToolScreen search={{ value: query, onChange: setQuery, label: searchLabel, placeholder }} more={more} moreTitle={title}>
      {chips && <ChipRow label={chips.label} labelHidden chips={chips.chips} className="mx-0 px-0" />}
      {recentChips && rows.length > 0 && <ChipRow label={recentChips.label} labelHidden className="mx-0 px-0" chips={[
        { id: "all", label: recentChips.all, active: !onlyRecent, onSelect: () => setOnlyRecent(false) },
        { id: "recent", label: recentChips.recent, active: onlyRecent, onSelect: () => setOnlyRecent(true) },
      ]} />}
      {rows.length === 0 ? empty : shown.length === 0 ? <div role="status">{noMatch}</div> : <ToolRows label={title}>
        {shown.map((item) => <ToolRow key={item.id} app={presentation} title={item.title} subtitle={item.subtitle} href={item.onOpen ? undefined : item.href ?? "#"} onOpen={item.onOpen}
          data={{ ...item.data, "data-personal-row": item.id }} />)}
      </ToolRows>}
    </ToolScreen>
  </div>;
}
