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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { EmptyState } from "@/components/empty-state";
import type { FieldMeta } from "./filter-builder";
import { ListResults, ListState } from "./list-state";
import { ListSortOptions, ListToolbar } from "./list-toolbar";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { RecordGrid, type GridColumn, type GridRow } from "./record-grid";
import { RecordPagination } from "./record-pagination";
import { ListViewOptions, type ViewSummary } from "./view-menu";
import type { PeopleTag } from "@/lib/people-chips";

/** False when a page passes only permission-filtered-out actions (a fragment of `false`), so the phone overflow button is not shown empty. */
function hasContent(node: React.ReactNode): boolean {
  if (isValidElement<{ children?: React.ReactNode }>(node) && node.type === Fragment) return Children.toArray(node.props.children).length > 0;
  return Children.toArray(node).length > 0;
}

/** The shared People / Companies / Audience list (founder, 17 Dec 2026, "People screen layout"): one card with the header row, a toolbar (saved lists as tabs, search, filter, columns, sort), the table or the empty state inside the frame, and the page controls and privacy line in the footer. Below lg the phone list order applies (PhoneListHead). */
export async function ListPage({ tenantId, objectType, title, total, page, create, actions, emptyImport, viewOnly, notice, state, viewId, query, parts, related, views, current, modified, writable, rows, copy, sourceAccess = false, basePath, lens, toolbarExtra, peopleTags }: {
  tenantId: string; objectType: ObjectType; title: string; total: number; page: number; create: React.ReactNode;
  /** Extra header actions (CRM-06 import and export), already permission-filtered by the page. */
  actions?: React.ReactNode;
  /** The empty state's second action (People: Import a spreadsheet), already permission-filtered by the page. */
  emptyImport?: React.ReactNode;
  /** HC-06C: the caller may use source rules (owner/admin). */
  sourceAccess?: boolean;
  /** A lens over the same list (the newsletter Audience): its own route, label, header strip and a toolbar slot inside the list state. */
  basePath?: string; lens?: React.ReactNode; toolbarExtra?: React.ReactNode;
  /** The People list (founder, 4 Dec 2026): the phone chips show All, these tags and Starred; the saved views move into the More menu. */
  peopleTags?: readonly PeopleTag[];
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
  return <ListState state={state} viewId={viewId}><PhoneListHead className="space-y-4">
    {notice && <Alert variant={notice === "sourceLocked" ? "default" : "destructive"}><AlertDescription>{t(({ viewUnavailable: "viewUnavailableNotice", invalidView: "invalidViewNotice", sourceLocked: "sourceLockedNotice", sourceInvalid: "sourceInvalidNotice" } as const)[notice])}</AlertDescription></Alert>}
    {viewOnly && <Alert><AlertDescription>{viewOnly}</AlertDescription></Alert>}
    {lens}
    {/* One card (founder, 17 Dec 2026), composed as the kit's people directory card (tables19): CardHeader with the title and an action group,
        CardContent with the toolbar and table, CardFooter with the page controls. On the phone list the card and its parts have no box of their own
        (phoneListFlat), so the phone header order holds. */}
    <Card {...phoneListFlat} data-list-card className="gap-0 py-0">
      <CardHeader {...phoneListFlat} className="grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto] gap-x-3 gap-y-2 px-0 pt-0 lg:px-4 lg:pt-4 lg:pb-3">
        <CardTitle {...phoneListFlat} className="min-w-0">
          <h1 className="flex items-center gap-2.5 text-page-title font-semibold tracking-tight">{title}<Badge variant="secondary" className="rounded-md tabular-nums">{format.number(total, "integer")}</Badge></h1>
        </CardTitle>
        <CardAction data-density="compact" data-list-actions {...phoneListSlot("actions")} className="row-span-1 row-start-1 flex items-center gap-1 self-center lg:gap-2">
          {hasContent(actions) && <div className="hidden lg:contents">{actions}</div>}
          <Popover><PopoverTrigger asChild><PhoneRoundButton label={t("moreListActions")} className="lg:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></PopoverTrigger>
            <PopoverContent align="end" className="flex w-72 max-w-[calc(100vw-2rem)] flex-col items-stretch gap-1 p-1.5 [&_[data-button]]:justify-start">
              {peopleTags && <ListViewOptions views={views} current={current} />}<ListSortOptions sorts={parts.sorts} />{hasContent(actions) && actions}
              <p data-list-privacy className="flex items-start gap-2 px-2 py-1.5 text-xs leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{copy.privacy}</p></PopoverContent></Popover>
          {writable && headerCreate}
        </CardAction>
      </CardHeader>
      <CardContent {...phoneListFlat} className="flex flex-col gap-4 px-0">
        {/* Toolbar: the saved lists as a segment bar (desktop), search, filter, columns and sort; the phone count sits at the end of the chip row. */}
        <div {...phoneListFlat} className="px-0 lg:px-4">
          <ListToolbar tenantId={tenantId} objectType={objectType} fields={parts.fields} sorts={parts.sorts} columns={parts.available} visibleColumns={parts.visible} related={related}
            views={views} currentView={current} modified={modified} writable={writable} searchLabel={copy.searchLabel} searchPlaceholder={copy.searchPlaceholder} phoneSearchPlaceholder={t("phoneSearchPlaceholder", { type: objectType === "company" ? "organization" : "person" })} sourceAccess={sourceAccess} leading={toolbarExtra} peopleTags={peopleTags}
            phoneCount={<span data-phone-count className="ms-1 whitespace-nowrap text-xs text-muted-foreground lg:hidden">{countLabel}</span>} />
        </div>
        {/* The table, or the empty state inside the same frame. */}
        <div className="lg:border-t">
          <ListResults>
            {rows.length ? <RecordGrid tenantId={tenantId} objectType={objectType} columns={parts.gridColumns} rows={rows} density={state.density} label={title} nameLabel={t("name")} writable={writable} />
              : <EmptyState solid className="min-h-[280px] lg:rounded-none lg:border-0" illustration={filtered ? "emptySearch" : objectType === "person" ? "emptyPeople" : "emptyList"} headingLevel={2} title={filtered ? copy.noMatch : page > 1 ? copy.pageEmpty : copy.emptyTitle}
                description={filtered ? t("tryAnotherSearchOrRemoveFilters") : page > 1 ? t("returnToTheFirstPage") : copy.emptyDescription}
                action={filtered || page > 1 ? <Button variant="outline" asChild><Link href={base}>{t("resetView")}</Link></Button> : writable ? create : undefined}
                secondary={emptyFirstPage && writable ? emptyImport : undefined} />}
          </ListResults>
        </div>
      </CardContent>
      {/* Footer: the page controls, then the privacy line (desktop). */}
      <CardFooter {...phoneListFlat} className="flex-col items-stretch gap-3 px-0 lg:border-t lg:px-4 lg:py-3">
        <RecordPagination base={base} params={query} page={page} total={total} label={copy.pages} />
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground max-lg:hidden"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{copy.privacy}</p>
      </CardFooter>
    </Card>
  </PhoneListHead></ListState>;
}
