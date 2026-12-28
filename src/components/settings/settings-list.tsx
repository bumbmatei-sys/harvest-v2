/** Derived from Shadcn UI Kit item list-block2 (premium), registry retrieved 2026-12-05 (registry @shadcnuikit/list-block2, preview https://shadcnuikit.com/blocks/dashboard-ui/list; read from the registry JSON with the environment token), approved 2026-12-05 (phone Settings list): a small muted heading over a card of divided Item rows (icon tile, title, chevron) and a separate destructive row. Switch rows follow list-block3 (approved 2026-11-27). Kit layout and markup, rewritten as a shared Harvest list; local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { SettingsLink } from "@/components/settings/settings-link";
import type { SettingsSectionId } from "@/lib/settings-sections";
import { createContext, useContext, useId } from "react";
import { ChevronRight, Copy, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Switch } from "@/components/ui/switch";

/** Inside the Settings pop-up the lists draw as the founder's reference (settings.css); elsewhere they keep the shared kit look. */
export const ReferenceChrome = createContext(false);

type RowBase = { id: string; label: string; icon: LucideIcon; /** A long label beside "Coming soon": closer spacing keeps it on one line. */ tight?: boolean; /** A destructive row keeps its chevron (a row that opens a confirmation, not one that acts at once); `false` takes it off a row that acts in place. */ chevron?: boolean; /** No tile at all: the reference's Notifications switches are the label and the switch only. */ plain?: boolean; /** Replaces the icon tile (a person's avatar). */ leading?: React.ReactNode; /** Replaces the value text (a badge). */ valueNode?: React.ReactNode; /** A letter shown in the tile instead of the icon (a person's initial). */ initial?: string; /** A second, quieter line under the label (the reference's detail). */ detail?: string; /** Muted text before the chevron (the current choice, an email). */ value?: string; destructive?: boolean };
/** A row that opens something (`onSelect`), follows a link (`href`), turns a setting on or off (`checked`), only shows a value, or shows a value to copy (an ID). */
export type SettingsListRow = RowBase & (
  | { kind: "open"; onSelect: () => void; disabled?: boolean }
  | { kind: "link"; href: string; /** Opens this part of the Settings pop-up over the page where the shell is there; `href` is the way without it. */ settings?: SettingsSectionId }
  | { kind: "switch"; checked: boolean; onCheckedChange: (checked: boolean) => void; disabled?: boolean }
  | { kind: "value" }
  | { kind: "copy"; value: string }
);
export type SettingsListGroup = { id: string; /** Extra content inside the card under the rows (the calendar link). Reference style only. */ footer?: React.ReactNode; /** The small muted heading; omit for an unlabelled card (Sign out). */ label?: string; rows: SettingsListRow[] };

const row = "min-h-14 w-full rounded-none border-x-0 border-t-0 px-4 text-start last:border-b-0";
const tile = "size-8 rounded-md border bg-muted text-muted-foreground";

function RowInner({ item, end }: { item: SettingsListRow; end?: React.ReactNode }) {
  return <>
    {item.plain ? null : <ItemMedia className={cn(tile, item.destructive && "bg-transparent text-destructive")}>{item.leading ?? <item.icon className="size-4" aria-hidden="true" />}</ItemMedia>}
    {/* The label keeps its full width; a long value (a ministry name, an email) is the part that truncates. */}
    <ItemContent className={cn("min-w-0", item.value && "flex-none")}><ItemTitle className={cn("max-w-full", item.kind !== "switch" && "truncate", item.destructive && "text-destructive")}>{item.label}</ItemTitle>{item.detail && <span className="text-xs text-muted-foreground">{item.detail}</span>}</ItemContent>
    {(item.value || item.valueNode || end) && <ItemActions className={cn("min-w-0 gap-2", item.value && "flex-1 justify-end")}>
      {item.valueNode}
      {item.value && <span className="min-w-0 truncate text-sm text-muted-foreground" data-settings-value="">{item.value}</span>}
      {end}
    </ItemActions>}
  </>;
}

function SwitchRow({ item }: { item: Extract<SettingsListRow, { kind: "switch" }> }) {
  const id = useId();
  return <Item role="listitem" size="sm" variant="outline" className={row} data-settings-row={item.id} asChild>
    <label htmlFor={id} className="relative cursor-pointer">
      {/* The switch's tap area stretches over the whole row (44px+), as the row is its label. */}
      <RowInner item={item} end={<Switch id={id} checked={item.checked} disabled={item.disabled} onCheckedChange={item.onCheckedChange} className="after:absolute after:inset-0 after:content-['']" />} />
    </label>
  </Item>;
}

/** A read-only value with a button that copies all of it (the value itself may be cut short to fit). */
function CopyButton({ name, value }: { name: string; value: string }) {
  const t = useTranslations("SettingsDialog.copyValue");
  return <button type="button" className="st-round" aria-label={t("copy", { name })} onClick={() => { void navigator.clipboard.writeText(value).then(() => notify.success(t("copied")), () => notify.error(t("failed"))); }}>
    <span className="st-round-face"><Copy aria-hidden="true" className="size-[18px]" /></span></button>;
}

function ListRow({ item }: { item: SettingsListRow }) {
  if (item.kind === "switch") return <SwitchRow item={item} />;
  const chevron = item.destructive || item.chevron === false ? undefined : <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />;
  if (item.kind === "value" || item.kind === "copy") return <Item role="listitem" size="sm" variant="outline" className={row} data-settings-row={item.id}><RowInner item={item} end={item.kind === "copy" ? <CopyButton name={item.label} value={item.value} /> : undefined} /></Item>;
  return <div role="listitem" className="border-b last:border-b-0">
    <Item size="sm" variant="outline" className={cn(row, "border-0 hover:bg-muted/60")} asChild data-settings-row={item.id}>
      {item.kind === "link" ? item.settings ? <SettingsLink section={item.settings} over alone href={item.href}><RowInner item={item} end={chevron} /></SettingsLink> : <Link href={item.href} prefetch={false}><RowInner item={item} end={chevron} /></Link>
        : <button type="button" onClick={item.onSelect} disabled={item.disabled}><RowInner item={item} end={chevron} /></button>}
    </Item>
  </div>;
}

/**
 * A grouped settings list (the phone Settings home and any other list of settings rows): a small muted heading over a rounded card of divided rows.
 * Each row has an icon tile, a label and either a muted value with a chevron, a switch, or a destructive action in red. Rows are 56px tall.
 */
function ReferenceRow({ item }: { item: SettingsListRow }) {
  const id = useId();
  const tile = item.plain ? null : item.leading ?? <span className="st-tile">{item.initial ? <span aria-hidden="true">{item.initial}</span> : <item.icon className="size-[18px]" aria-hidden="true" />}</span>;
  const label = <span className="st-grow"><span data-slot="item-title" className={cn("st-title", item.destructive && "text-destructive")}>{item.label}</span>{item.detail && <span className="st-detail">{item.detail}</span>}</span>;
  const value = item.valueNode ? <span className="st-value" data-settings-value="">{item.valueNode}</span> : item.value ? <span className="st-value" data-settings-value="">{item.value}</span> : null;
  const cls = (item.destructive ? "st-item st-danger" : "st-item") + (item.plain ? " st-plain" : "") + (item.tight ? " st-tight" : "");
  if (item.kind === "switch") return <label htmlFor={id} className={`${cls} st-switch-row`} data-settings-row={item.id}>{tile}{label}{value}<Switch id={id} checked={item.checked} disabled={item.disabled} onCheckedChange={item.onCheckedChange} className="after:absolute after:inset-0 after:content-['']" /></label>;
  if (item.kind === "value") return <div className={cls} data-settings-row={item.id}>{tile}{label}{value}</div>;
  if (item.kind === "copy") return <div className={cls} data-settings-row={item.id}>{tile}{label}{value}<CopyButton name={item.label} value={item.value} /></div>;
  const chevron = item.chevron === false || (item.destructive && !item.chevron) ? null : <span className="st-chev"><ChevronRight className="size-[17px] rtl:rotate-180" aria-hidden="true" /></span>;
  if (item.kind === "link") return item.settings ? <SettingsLink section={item.settings} over alone href={item.href} className={cls} data-settings-row={item.id}>{tile}{label}{value}{chevron}</SettingsLink>
    : <Link href={item.href} prefetch={false} className={cls} data-settings-row={item.id}>{tile}{label}{value}{chevron}</Link>;
  return <button type="button" className={cls} onClick={item.onSelect} disabled={item.disabled} data-settings-row={item.id}>{tile}{label}{value}{chevron}</button>;
}

export function SettingsList({ groups, className }: { groups: readonly SettingsListGroup[]; className?: string }) {
  const base = useId(), reference = useContext(ReferenceChrome);
  if (reference) return <div className={cn("flex w-full flex-col", className)} data-settings-list="">
    {groups.filter((group) => group.rows.length > 0).map((group) => {
      const heading = `${base}-${group.id}`;
      return <section key={group.id} aria-labelledby={group.label ? heading : undefined} className="st-group" data-settings-group={group.id}>
        {group.label && <h2 id={heading} className="st-group-title">{group.label}</h2>}
        <div className="st-card">{group.rows.map((item) => <ReferenceRow key={item.id} item={item} />)}{group.footer && <div className="st-footer">{group.footer}</div>}</div>
      </section>;
    })}
  </div>;
  return <div className={cn("flex w-full flex-col gap-5", className)} data-settings-list="">
    {groups.filter((group) => group.rows.length > 0).map((group) => {
      const heading = `${base}-${group.id}`;
      return <section key={group.id} aria-labelledby={group.label ? heading : undefined} className="flex flex-col gap-2" data-settings-group={group.id}>
        {group.label && <h3 id={heading} className="px-1 text-xs font-medium text-muted-foreground">{group.label}</h3>}
        <Card className="gap-0 overflow-hidden py-0">
          <ItemGroup aria-labelledby={group.label ? heading : undefined} className="gap-0 has-data-[size=sm]:gap-0">
            {group.rows.map((item) => <ListRow key={item.id} item={item} />)}
          </ItemGroup>
        </Card>
      </section>;
    })}
  </div>;
}
