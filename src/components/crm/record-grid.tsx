/** Derived from Shadcn UI Kit item tables19 (premium), registry retrieved 2026-12-17, approved 2026-11-16 (People screen layout). Local changes: docs/ui-sources.md. */
"use client";
import { avatarTone } from "@/lib/avatar-tone";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { NAME_MIN_WIDTH, type Density, type ObjectType } from "@/lib/crm-fields";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Building2, ChevronRight, UserMinus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { consentTone } from "@/lib/crm-consent-tone";
import { StatusBadge } from "@/components/status-badge";
import { initials } from "./format";

/** One of the four gradient avatar tones (`--hv-avatar-1..4`, the founder navigation mockup), stable per person: a row keeps its colour on every page and sort. */
import { RowSummary, type RowSummaryData } from "./list-row-summary";
import { SidePaneButton } from "@/components/side-pane/side-pane-context";
import { useCrmRequest } from "./request";
import { PersonStar } from "./person-star";
import { useListSelection } from "@/components/list-selection";
import type { ContactKind } from "@/lib/contact-kinds";
import { Checkbox } from "@/components/ui/checkbox";

export type EditSpec = { kind: "text" | "email" | "tel" | "number" | "date" | "boolean" | "select"; value: string; options?: { value: string; label: string }[]; target: "builtin" | "custom"; field: string; maxLength?: number };
export type GridCell = { text: string; muted?: boolean; href?: string; external?: boolean; badge?: "granted" | "withdrawn" | "none"; more?: number; title?: string; label?: string; edit?: EditSpec;
  /** A row action rendered as an icon button: one request, then the page refreshes (the newsletter Audience uses it to remove a person from a list). */
  action?: { label: string; url: string; method: "POST" | "PATCH" | "DELETE"; body: unknown } };
export type GridRow = { id: string; version: number; name: string; href: string; secondary: string; cells: Record<string, GridCell>;
  /** Phone card details (status and contact links) shown under the name while the grid is narrow. */ summary?: RowSummaryData;
  /** The phone list row's caption under the name (prototype: "role · organization"); falls back to `secondary`. */ caption?: string;
  /** People only (0194): the viewer's own star; when set, the phone row shows the star toggle in place of the chevron (founder decision, 21 Dec 2026). */ starred?: boolean;
  /** People only: the kinds the person has, for the bulk "Set kind" marks. */ kinds?: ContactKind[] };
export type GridColumn = { key: string; label: string; width: number; numeric?: boolean };

const CELL_PADDING = 16;
/**
 * Per-grid container-query rules: column i shows only once the card can fit the Name
 * minimum plus every earlier column. Any column set therefore fits without the card
 * ever scrolling sideways, at any sidebar state (the CRM-02 overflow guarantee).
 */
function columnRules(gridId: string, columns: GridColumn[]) {
  let needed = NAME_MIN_WIDTH + CELL_PADDING * 2;
  return columns.map((column, index) => {
    needed += column.width;
    const selector = `[data-grid="${gridId}"] [data-col="${index + 1}"]`;
    return `${selector}{display:none}@container (min-width:${needed}px){${selector}{display:table-cell}}`;
  }).join("");
}

export function RecordGrid({ tenantId, objectType, columns, rows, density, label, nameLabel, writable }: {
  tenantId: string; objectType: ObjectType; columns: GridColumn[]; rows: GridRow[]; density: Density; label: string; nameLabel: string; writable: boolean;
}) {
  const t = useTranslations("Crm");
  const router = useRouter();
  const crmRequest = useCrmRequest();
  const gridId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const cardRef = useRef<HTMLDivElement>(null), tableRef = useRef<HTMLTableElement>(null);
  const [active, setActive] = useState({ row: 0, col: 0 }), [editing, setEditing] = useState<{ row: number; col: number; draft: string } | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [versions, setVersions] = useState<Record<string, number>>({});
  const [hiddenCount, setHiddenCount] = useState(0);
  const committing = useRef(false);
  const selection = useListSelection();
  const ids = rows.map((row) => row.id), chosen = selection ? ids.filter((id) => selection.selected.has(id)).length : 0;

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const observer = new ResizeObserver(([entry]) => {
      let needed = NAME_MIN_WIDTH + CELL_PADDING * 2, hidden = 0;
      for (const column of columns) { needed += column.width; if (needed > entry.contentRect.width) hidden += 1; }
      setHiddenCount(hidden);
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, [columns]);

  const cellAt = (row: number, col: number) => tableRef.current?.querySelector<HTMLElement>(`[data-cell="${row}:${col}"]`) ?? null;
  /** Column indexes currently shown (container queries may hide trailing ones). */
  const shownColumns = () => [0, ...columns.map((_, index) => index + 1).filter((index) => cellAt(0, index)?.offsetParent)];
  function focusCell(row: number, col: number) { setActive({ row, col }); requestAnimationFrame(() => cellAt(row, col)?.focus()); }
  function move(dRow: number, dCol: number) {
    const shown = shownColumns(), position = shown.indexOf(active.col);
    let row = active.row, index = position + dCol;
    // Like Twenty: moving right from the last column wraps to the next row's first cell.
    if (index >= shown.length) { if (row < rows.length - 1) { row += 1; index = 0; } else index = shown.length - 1; }
    if (index < 0) { if (row > 0) { row -= 1; index = shown.length - 1; } else index = 0; }
    row = Math.min(Math.max(row + dRow, 0), rows.length - 1);
    focusCell(row, shown[index]);
  }
  const editSpec = (row: number, col: number) => (col === 0 ? undefined : rows[row]?.cells[columns[col - 1].key]?.edit);
  function startEdit(row: number, col: number) {
    const spec = editSpec(row, col);
    if (!spec || !writable) return;
    setError(""); setEditing({ row, col, draft: spec.value });
  }
  async function runAction(action: NonNullable<GridCell["action"]>) {
    setBusy(true); setError("");
    const result = await crmRequest(action.url, { method: action.method, body: action.body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }
  async function commit(then?: () => void) {
    if (!editing || committing.current) return;
    const spec = editSpec(editing.row, editing.col)!, record = rows[editing.row];
    const draft = editing.draft.trim();
    if (draft === spec.value) { setEditing(null); focusCell(editing.row, editing.col); then?.(); return; }
    const base = `/api/workspaces/${tenantId}/${objectType === "person" ? "contacts" : "companies"}/${record.id}`;
    const version = versions[record.id] ?? record.version;
    let typed: string | number | boolean | null = draft;
    if (spec.target === "custom") typed = draft === "" ? null : spec.kind === "number" ? Number(draft) : spec.kind === "boolean" ? draft === "true" : draft;
    committing.current = true; setBusy(true);
    const result = spec.target === "custom"
      ? await crmRequest<{ version: number }>(`${base}/fields`, { method: "PATCH", body: { version, values: { [spec.field]: typed } } })
      : await crmRequest<{ version: number }>(base, { method: "PATCH", body: { version, [spec.field]: draft } });
    committing.current = false; setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setVersions((list) => ({ ...list, [record.id]: result.data.version }));
    const position = { row: editing.row, col: editing.col };
    setEditing(null); setError(""); router.refresh();
    focusCell(position.row, position.col); then?.();
  }
  function onGridKeyDown(event: React.KeyboardEvent) {
    // An editor keeps every key. A button or link in a cell (the star, the side pane) keeps Enter and F2, which press it instead of opening
    // the record; the arrows, Home and End still move the grid.
    const target = event.target as Element;
    if (editing || target.closest("input, select, textarea")) return;
    if ((event.key === "Enter" || event.key === "F2") && target.closest("a[href], button")) return;
    const keys: Record<string, () => void> = {
      ArrowUp: () => move(-1, 0), ArrowDown: () => move(1, 0), ArrowLeft: () => move(0, -1), ArrowRight: () => move(0, 1),
      Home: () => focusCell(active.row, 0), End: () => { const shown = shownColumns(); focusCell(active.row, shown[shown.length - 1]); },
      Enter: () => { if (active.col === 0) router.push(rows[active.row].href); else startEdit(active.row, active.col); },
      F2: () => startEdit(active.row, active.col),
    };
    const action = keys[event.key];
    if (action) { event.preventDefault(); action(); }
  }
  function onEditorKeyDown(event: React.KeyboardEvent) {
    if (!editing) return;
    if (event.key === "Escape") { event.preventDefault(); const at = editing; setEditing(null); setError(""); focusCell(at.row, at.col); }
    if (event.key === "Enter") { event.preventDefault(); void commit(); }
    if (event.key === "Tab") { event.preventDefault(); void commit(() => move(0, event.shiftKey ? -1 : 1)); }
  }
  const rowHeight = density === "compact" ? "h-9" : "h-12";
  // Phone list pages (prototype, founder 3 Dec 2026): plain rows with an avatar or icon, the name, a caption line and a chevron; the grid card is hidden.
  // People rows (founder, 4 Dec 2026) end with the viewer's star toggle beside the link instead of the chevron; the desktop table has it by the name.
  // A row action kept in a cell (remove from this list) stays reachable on the phone, at the end of the row.
  const rowAction = (row: GridRow) => writable ? Object.values(row.cells).find((cell) => cell.action)?.action : undefined;
  const phoneRows = <ul aria-label={label} data-phone-rows className="hidden phone-list:block">
    {rows.map((row) => <li key={row.id} className="flex items-center gap-1 border-b last:border-b-0">
      {selection?.selecting ? <label className="flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 [[data-unified-phone]_&]:min-h-14 [[data-unified-phone]_&]:py-2">
        <Checkbox checked={selection.selected.has(row.id)} onCheckedChange={(on) => selection.toggle(row.id, on === true)} aria-label={t("selectPerson", { name: row.name })} className="size-6" />
        <Avatar className="size-9 border bg-card" aria-hidden="true" data-avatar-tone={avatarTone(row.id)}><AvatarFallback className="bg-transparent text-xs text-foreground">{initials(row.name)}</AvatarFallback></Avatar>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.name}</span>{(row.caption ?? row.secondary) && <span className="block truncate text-xs text-muted-foreground">{row.caption ?? row.secondary}</span>}</span>
      </label> : <><Link href={row.href} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 outline-none [[data-unified-phone]_&]:min-h-14 [[data-unified-phone]_&]:py-2 focus-visible:ring-2 focus-visible:ring-ring">
        {objectType === "company" ? <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground"><Building2 className="size-[18px]" /></span>
          : <Avatar className="size-9 border bg-card" aria-hidden="true" data-avatar-tone={avatarTone(row.id)}><AvatarFallback className="bg-transparent text-xs text-foreground">{initials(row.name)}</AvatarFallback></Avatar>}
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.name}</span>{(row.caption ?? row.secondary) && <span className="block truncate text-xs text-muted-foreground">{row.caption ?? row.secondary}</span>}</span>
        {row.starred === undefined && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
      </Link>
      {row.starred !== undefined && <PersonStar tenantId={tenantId} contactId={row.id} name={row.name} starred={row.starred} />}
      {rowAction(row) && <Button type="button" variant="ghost" size="icon" disabled={busy} aria-label={rowAction(row)!.label} title={rowAction(row)!.label} onClick={() => void runAction(rowAction(row)!)} className="size-11 shrink-0"><UserMinus aria-hidden="true" /></Button>}</>}</li>)}
  </ul>;
  // The list card (ListPage) frames the grid: on desktop this is the table only, with its own container for the column rules.
  return <>{phoneRows}<div ref={cardRef} className="@container min-w-0 phone-list:hidden">
    <style>{columnRules(gridId, columns)}</style>
    {hiddenCount > 0 && <p aria-live="polite" className="border-b px-4 py-1.5 text-xs text-muted-foreground max-lg:hidden">{t("columnsHiddenAtThisWidth", { count: hiddenCount })}</p>}
    {error && <p role="alert" className="border-b bg-destructive/5 px-4 py-1.5 text-xs text-destructive">{error}</p>}
    <Table ref={tableRef} role="grid" aria-label={label} aria-rowcount={rows.length + 1} data-grid={gridId} className="table-fixed [&_td:first-child]:ps-4 [&_td:last-child]:pe-4 [&_th:first-child]:ps-4 [&_th:last-child]:pe-4" onKeyDown={onGridKeyDown}>
      <TableHeader className="sticky top-0 z-10 bg-card"><TableRow role="row" className="border-t bg-muted/50 hover:bg-muted/50 [&_th]:text-muted-foreground">
        <TableHead role="columnheader" aria-label={selection ? nameLabel : undefined} className="pl-3.5 lg:pl-4">{selection ? <span className="flex items-center gap-1">
          <label className="relative z-10 -my-2 -ms-2 flex size-11 shrink-0 items-center justify-center lg:size-7"><Checkbox checked={chosen > 0 && chosen === ids.length ? true : chosen > 0 ? "indeterminate" : false} onCheckedChange={(on) => selection.setAll(ids, on === true)} aria-label={t("selectAllPeople")} className="size-6" /></label>{nameLabel}</span> : nameLabel}</TableHead>
        {columns.map((column, index) => <TableHead role="columnheader" key={column.key} data-col={index + 1} style={{ width: column.width }} className={cn("truncate", column.numeric && "text-right", index === columns.length - 1 && "pr-4")} title={column.label}>{column.label}</TableHead>)}
      </TableRow></TableHeader>
      <TableBody>{rows.map((row, rowIndex) => <TableRow role="row" key={row.id} className={cn(rowHeight, "relative")}>
        <TableCell role="gridcell" data-cell={`${rowIndex}:0`} tabIndex={active.row === rowIndex && active.col === 0 ? 0 : -1} onFocus={() => setActive({ row: rowIndex, col: 0 })}
          className={cn("overflow-hidden pl-3.5 outline-none lg:pl-4 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", density === "compact" ? "py-0.5" : "py-1.5")}>
          {/* While the card is narrow (phone card rows) the name link covers the whole row, so tapping anywhere opens the record. */}
          <div className="flex min-w-0 items-center gap-1">{selection && <label className="relative z-10 -my-2 -ms-2 flex size-11 shrink-0 items-center justify-center lg:size-7"><Checkbox checked={selection.selected.has(row.id)} onCheckedChange={(on) => selection.toggle(row.id, on === true)} aria-label={t("selectPerson", { name: row.name })} className="size-6" /></label>}<Link href={row.href} tabIndex={-1} className="flex min-w-0 flex-1 items-center gap-3 rounded-sm font-medium after:absolute after:inset-0 hover:underline @xl:after:hidden">
            <Avatar className={cn(objectType === "company" && "rounded-md", density === "compact" ? "size-6" : "size-7 lg:size-8")} aria-hidden="true"><AvatarFallback className={cn("text-xs text-muted-foreground", objectType === "company" && "rounded-md")}>{initials(row.name)}</AvatarFallback></Avatar>
            <span className="min-w-0"><span className="block truncate">{row.name}</span>{row.secondary && <span className="block truncate text-xs font-normal text-muted-foreground @xl:hidden">{row.secondary}</span>}</span>
          </Link>
          {/* Phase 0 S5: a person opens in the shared side pane beside the list (the record page stays one click on the name). */}
          {row.starred !== undefined && <PersonStar tenantId={tenantId} contactId={row.id} name={row.name} starred={row.starred} className="relative z-10 -my-2 lg:size-7" />}
          {objectType === "person" && <SidePaneButton target={{ view: "person", id: row.id }} name={row.name} className="relative z-10 -my-2 lg:size-7" />}</div>
          {row.summary && <RowSummary data={row.summary} indent={density === "compact" ? "pl-9" : "pl-10 lg:pl-11"} />}
        </TableCell>
        {columns.map((column, index) => {
          const cell = row.cells[column.key] ?? { text: "", muted: true }, col = index + 1;
          const isEditing = editing?.row === rowIndex && editing.col === col, spec = cell.edit;
          return <TableCell role="gridcell" key={column.key} data-col={col} data-cell={`${rowIndex}:${col}`} aria-readonly={!(writable && spec)} tabIndex={active.row === rowIndex && active.col === col ? 0 : -1}
            onFocus={() => setActive({ row: rowIndex, col })} onDoubleClick={() => startEdit(rowIndex, col)} title={isEditing ? undefined : cell.title ?? cell.text}
            className={cn("overflow-hidden text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", column.numeric && "text-right tabular-nums", index === columns.length - 1 && "pr-4", density === "compact" && "py-0.5")}>
            {isEditing && spec ? (spec.kind === "boolean" || spec.kind === "select"
              ? <NativeSelect autoFocus aria-label={t("editColumnForRecord", { column: column.label, name: row.name })} value={editing.draft} disabled={busy} onKeyDown={onEditorKeyDown} onChange={(event) => setEditing({ ...editing, draft: event.target.value })} onBlur={() => void commit()} size="sm" className="h-7 w-full py-0 text-xs">
                <NativeSelectOption value="">{t("empty")}</NativeSelectOption>
                {(spec.kind === "boolean" ? [{ value: "true", label: t("yes") }, { value: "false", label: t("no") }] : spec.options ?? []).map((option) => <NativeSelectOption key={option.value} value={option.value}>{option.label}</NativeSelectOption>)}
              </NativeSelect>
              : <Input autoFocus aria-label={t("editColumnForRecord", { column: column.label, name: row.name })} type={spec.kind} value={editing.draft} maxLength={spec.maxLength ?? 500} disabled={busy} onKeyDown={onEditorKeyDown} onChange={(event) => setEditing({ ...editing, draft: event.target.value })} onBlur={() => void commit()} className="h-7 text-xs" />)
              : cell.badge ? <StatusBadge tone={consentTone(cell.badge)} label={cell.text} />
              : <span className="flex min-w-0 items-center gap-1.5">{cell.href
                ? <a href={cell.href} tabIndex={-1} aria-label={cell.label} target={cell.external ? "_blank" : undefined} rel={cell.external ? "noreferrer" : undefined} className={cn("block min-w-0 truncate hover:underline", cell.muted && "text-muted-foreground")}>{cell.text}</a>
                : <span className={cn("block min-w-0 truncate", cell.muted && "text-muted-foreground")}>{cell.text}</span>}
                {cell.more ? <Badge variant="outline" className="h-5 shrink-0 rounded-md px-1.5 text-xs font-normal">{t("moreCount", { count: cell.more })}</Badge> : null}
                {cell.action && writable && <Button type="button" variant="ghost" size="icon" tabIndex={-1} disabled={busy} aria-label={cell.action.label} title={cell.action.label} onClick={() => void runAction(cell.action!)} className="-my-2 size-11 shrink-0 lg:size-7"><UserMinus aria-hidden="true" /></Button>}</span>}
          </TableCell>;
        })}
      </TableRow>)}</TableBody>
    </Table>
  </div></>;
}
