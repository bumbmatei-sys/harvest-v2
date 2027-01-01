/** Derived from Shadcn UI Kit item tables19 (premium), registry retrieved 2026-12-17, approved 2026-11-16 (People screen layout). Local changes: docs/ui-sources.md. */
import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Children, Fragment, cloneElement, isValidElement } from "react";
import { Ellipsis, ShieldCheck } from "lucide-react";
import type { ObjectType, ViewState } from "@/lib/crm-fields";
import type { ViewNotice } from "@/server/crm-list-view";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import type { FieldMeta } from "./filter-builder";
import { ListResults, ListState } from "./list-state";
import { ListSortOptions, ListToolbar } from "./list-toolbar";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneMoreGroup, PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { RecordGrid, type GridColumn, type GridRow } from "./record-grid";
import { RecordPagination } from "./record-pagination";
import { ListSelectionProvider, SelectionBar, SelectRow } from "@/components/list-selection";
import { SetKind } from "./set-kind";
import { ListViewOptions, PhoneFilterRow, PhoneViewRows, type ViewSummary } from "./view-menu";
import type { PeopleTag } from "@/lib/people-chips";
import type { ContactKind } from "@/lib/contact-kinds";

/** False when a page passes only permission-filtered-out actions (a fragment of `false`), so the phone overflow button is not shown empty. */
function hasContent(node: React.ReactNode): boolean {
  if (isValidElement<{ children?: React.ReactNode }>(node) && node.type === Fragment) return Children.toArray(node.props.children).length > 0;
  return Children.toArray(node).length > 0;
}

/** The shared People / Companies / Audience list (founder, 17 Dec 2026, "People screen layout"): one card with the header row, a toolbar (saved lists as tabs, search, filter, columns, sort), the table or the empty state inside the frame, and the page controls and privacy line in the footer. Below lg the phone list order applies (PhoneListHead). */
export async function ListPage({ tenantId, objectType, title, total, page, create, actions, emptyImport, viewOnly, notice, state, viewId, query, parts, related, views, current, modified, writable, rows, copy, sourceAccess = false, basePath, lens, toolbarExtra, phoneActions, peopleTags, peopleKinds, followUps }: {
  tenantId: string; objectType: ObjectType; title: string; total: number; page: number; create: React.ReactNode;
  /** Extra header actions (CRM-06 import and export), already permission-filtered by the page. */
  actions?: React.ReactNode;
  /** The empty state's second action (People: Import a spreadsheet), already permission-filtered by the page. */
  emptyImport?: React.ReactNode;
  /** HC-06C: the caller may use source rules (owner/admin). */
  sourceAccess?: boolean;
  /** A lens over the same list (the newsletter Audience): its own route, label, header strip and a toolbar slot inside the list state. */
  basePath?: string; lens?: React.ReactNode; toolbarExtra?: React.ReactNode;
  /** Round buttons beside the phone header's menu (the Audience: new list, save as group). */ phoneActions?: React.ReactNode;
  /** The People list (founder, 4 Dec 2026): the phone chips show All, these tags and Starred; the saved views move into the More menu. */
  peopleTags?: readonly PeopleTag[]; peopleKinds?: readonly ContactKind[]; /** R4: add the Follow-ups chip (members who work follow-ups). */ followUps?: boolean;
  viewOnly: string | null; notice: ViewNotice; state: ViewState; viewId: string | null; query: string;
  parts: { fields: FieldMeta[]; sorts: { value: string; label: string }[]; available: { key: string; label: string }[]; visible: string[]; gridColumns: GridColumn[] };
  related: Record<string, string>; views: ViewSummary[]; current: ViewSummary; modified: boolean; writable: boolean; rows: GridRow[];
  copy: { searchLabel: string; searchPlaceholder: string; noMatch: string; pageEmpty: string; emptyTitle: string; emptyDescription: string; pages: string; privacy: string };
}) {
  const t = await getTranslations("Crm");
  const format = await getFormatter();
  const base = basePath ?? `/workspaces/${tenantId}/crm/${objectType === "person" ? "people" : "companies"}`;
  const filtered = state.q !== "" || state.filters.length > 0 || state.sources.length > 0;
  // The header's create button also gets the phone list's round add button (prototype); the empty state keeps the text button.
  const headerCreate = isValidElement<{ phoneTrigger?: boolean }>(create) ? cloneElement(create, { phoneTrigger: true }) : create;
  const emptyFirstPage = !filtered && page <= 1;
  const countLabel = t("phoneCount", { type: objectType === "company" ? "organization" : "person", count: total });
  // Bulk "Set kind": the People list only, for those who may edit people.
  const selectable = objectType === "person" && !basePath && writable;
  return <ListState state={state} viewId={viewId}><ListSelectionProvider listKey={`${query}|${page}`} enabled={selectable}><PhoneListHead className="space-y-4">
    {notice && <Alert variant={notice === "sourceLocked" ? "default" : "destructive"}><AlertDescription>{t(({ viewUnavailable: "viewUnavailableNotice", invalidView: "invalidViewNotice", sourceLocked: "sourceLockedNotice", sourceInvalid: "sourceInvalidNotice" } as const)[notice])}</AlertDescription></Alert>}
    {viewOnly && <Alert><AlertDescription>{viewOnly}</AlertDescription></Alert>}
    {lens}
    {/* One card (founder, 17 Dec 2026), composed as the kit's people directory card (tables19): CardHeader with the title and an action group,
        CardContent with the toolbar and table, CardFooter with the page controls. On the phone list the card and its parts have no box of their own
        (phoneListFlat), so the phone header order holds. */}
    <Card {...phoneListFlat} data-list-card className="gap-0 py-0">
      {/* Header row (kit tables19): the title with its count badge, then Import, Export and the add button in the card action. The phone list reorders these (search and add first). */}
      <CardHeader {...phoneListFlat} data-head-flat="" className="@container-normal flex flex-wrap items-center justify-between gap-x-3 gap-y-2 max-lg:flex-nowrap max-lg:px-0 lg:px-4 lg:pt-4 lg:pb-3">
        <div {...phoneListFlat} data-head="title" className="min-w-0">
          <CardTitle className="text-page-title tracking-tight"><h1 className="flex items-center gap-2.5">{title}<Badge variant="secondary" className="rounded-md tabular-nums">{format.number(total, "integer")}</Badge></h1></CardTitle>
        </div>
        <CardAction data-density="comfortable" data-head="add" data-list-actions {...phoneListSlot("actions")} className="row-span-1 row-start-auto flex shrink-0 items-center gap-1 lg:gap-2">
          {/* The earlier phone menu keeps its popover; the unified phone shows the reference's bottom sheet (sort lives in its filter sheet). */}
          <Popover><PopoverTrigger asChild><PhoneRoundButton label={t("moreListActions")} className="lg:hidden [[data-unified-phone]_&]:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></PopoverTrigger>
            <PopoverContent align="end" className="flex w-72 max-w-[calc(100vw-2rem)] flex-col items-stretch gap-1 p-1.5 [&_[data-button]]:justify-start">
              {peopleTags && <ListViewOptions views={views} current={current} />}<ListSortOptions sorts={parts.sorts} /><SelectRow variant="menu" />{hasContent(actions) && actions}
              <p data-list-privacy className="flex items-start gap-2 px-2 py-1.5 text-xs leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{copy.privacy}</p></PopoverContent></Popover>
          {phoneActions && <div className="contents lg:hidden">{phoneActions}</div>}
          <PhoneMoreSheet title={title} filter active={state.filters.length > 0 || state.sources.length > 0 || modified}>
              <PhoneFilterRow />
              <PhoneViewRows modified={modified} writable={writable} ownedEditable={writable && current.kind !== "system"} />
              {peopleTags && <ListViewOptions views={views} current={current} />}
              {(selectable || hasContent(actions)) && <><PhoneMoreGroup /><SelectRow variant="sheet" />{hasContent(actions) && actions}</>}
              <p data-list-privacy className="flex items-start gap-2 px-2 py-1.5 text-xs leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{copy.privacy}</p>
          </PhoneMoreSheet>
          {writable && headerCreate}</CardAction>
      </CardHeader>
      {/* Content (kit tables19): the toolbar row, then the table frame, or the empty state inside the same frame. */}
      <CardContent {...phoneListFlat} data-head-flat="" className="flex flex-col gap-0 px-0">
        <div {...phoneListFlat} data-head-flat="" className="lg:px-4 lg:pb-3">
          <ListToolbar menuActions={hasContent(actions) ? actions : undefined} tenantId={tenantId} objectType={objectType} fields={parts.fields} sorts={parts.sorts} columns={parts.available} visibleColumns={parts.visible} related={related}
            views={views} currentView={current} modified={modified} writable={writable} searchLabel={copy.searchLabel} searchPlaceholder={copy.searchPlaceholder} phoneSearchPlaceholder={t("phoneSearchPlaceholder")} sourceAccess={sourceAccess} leading={toolbarExtra} peopleTags={peopleTags} peopleKinds={peopleKinds} followUps={followUps}
            phoneCount={<span data-phone-count className="ms-1 whitespace-nowrap text-xs text-muted-foreground lg:hidden [[data-unified-phone]_&]:sr-only">{countLabel}</span>} />
        </div>
        {selectable && <SelectionBar><SetKind tenantId={tenantId} people={rows.map((row) => ({ id: row.id, kinds: row.kinds ?? [] }))} /></SelectionBar>}
        <ListResults>
          {rows.length ? <RecordGrid tenantId={tenantId} objectType={objectType} columns={parts.gridColumns} rows={rows} density={state.density} label={title} nameLabel={t("name")} writable={writable} />
            : <div data-crm-empty=""><EmptyState solid className="min-h-[280px] lg:rounded-none lg:border-0 lg:border-t" illustration={filtered ? "emptySearch" : objectType === "person" ? "emptyPeople" : "emptyList"} headingLevel={2} title={filtered ? copy.noMatch : page > 1 ? copy.pageEmpty : copy.emptyTitle}
              description={filtered ? t("tryAnotherSearchOrRemoveFilters") : page > 1 ? t("returnToTheFirstPage") : copy.emptyDescription}
              action={filtered || page > 1 ? <Button variant="outline" asChild><Link href={base}>{t("resetView")}</Link></Button> : writable ? create : undefined}
              secondary={emptyFirstPage && writable ? emptyImport : undefined} /></div>}
        </ListResults>
      </CardContent>
      {/* Footer (kit tables19): the range and page controls, then the privacy line (desktop). */}
      <CardFooter className="flex-wrap justify-between gap-3 max-lg:px-0 lg:border-t lg:py-3">
        <RecordPagination card base={base} params={query} page={page} total={total} label={copy.pages} />
        <p className="flex w-full items-start gap-2 text-xs leading-relaxed text-muted-foreground max-lg:hidden"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{copy.privacy}</p>
      </CardFooter>
    </Card>
  </PhoneListHead></ListSelectionProvider></ListState>;
}
