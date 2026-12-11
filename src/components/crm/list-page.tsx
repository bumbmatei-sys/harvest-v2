import { getFormatter, getTranslations } from "next-intl/server";
import Link from "next/link";
import { Children, Fragment, cloneElement, isValidElement } from "react";
import { Ellipsis, ShieldCheck, type LucideIcon } from "lucide-react";
import type { ObjectType, ViewState } from "@/lib/crm-fields";
import type { ViewNotice } from "@/server/crm-list-view";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

/** The shared People / Companies list: header, view bar, configurable grid, empty states, pages. */
export async function ListPage({ tenantId, objectType, icon: Icon, title, description, total, page, create, actions, viewOnly, notice, state, viewId, query, parts, related, views, current, modified, writable, rows, copy, sourceAccess = false, basePath, eyebrow, lens, toolbarExtra, peopleTags }: {
  tenantId: string; objectType: ObjectType; icon: LucideIcon; title: string; description: string; total: number; page: number; create: React.ReactNode;
  /** Extra header actions (CRM-06 import and export), already permission-filtered by the page. */
  actions?: React.ReactNode;
  /** HC-06C: the caller may use source rules (owner/admin). */
  sourceAccess?: boolean;
  /** A lens over the same list (the newsletter Audience): its own route, label, header strip and a toolbar slot inside the list state. */
  basePath?: string; eyebrow?: string; lens?: React.ReactNode; toolbarExtra?: React.ReactNode;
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
  return <ListState state={state} viewId={viewId}><PhoneListHead className="space-y-4">
    {/* Header (founder, 3 Dec 2026): compact 32px actions (44px tap area below lg). On a phone the eyebrow and the description are left out, and the
        secondary actions (import, export) and the privacy note move into a More menu beside the primary create button. On the phone list
        (founder, 5 Dec 2026) PhoneListHead orders it: the search with More and add on its right, the chips, then the count line. */}
    <div {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 max-lg:flex-nowrap lg:items-end">
      <div {...phoneListFlat} className="min-w-0"><div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground max-lg:hidden"><Icon className="size-3.5" aria-hidden="true" />{eyebrow ?? t("crm")}</div>
        <h1 className="flex items-center gap-2.5 text-page-title font-semibold tracking-tight">{title}<Badge variant="secondary" className="rounded-md tabular-nums">{format.number(total, "integer")}</Badge></h1>
        {description && <p className="mt-1 text-sm text-muted-foreground max-lg:hidden">{description}</p>}
        <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden">{t("phoneCount", { type: objectType === "company" ? "organization" : "person", count: total })}</p></div>
      <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1 lg:gap-2">
        {hasContent(actions) && <div className="hidden lg:contents">{actions}</div>}
        <Popover><PopoverTrigger asChild><PhoneRoundButton label={t("moreListActions")} className="lg:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></PopoverTrigger>
          <PopoverContent align="end" className="flex w-72 max-w-[calc(100vw-2rem)] flex-col items-stretch gap-1 p-1.5 [&_[data-button]]:justify-start">
            {peopleTags && <ListViewOptions views={views} current={current} />}<ListSortOptions sorts={parts.sorts} />{hasContent(actions) && actions}
            <p data-list-privacy className="flex items-start gap-2 px-2 py-1.5 text-xs leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{copy.privacy}</p></PopoverContent></Popover>
        {writable && headerCreate}</div>
    </div>
    {notice && <Alert variant={notice === "sourceLocked" ? "default" : "destructive"}><AlertDescription>{t(({ viewUnavailable: "viewUnavailableNotice", invalidView: "invalidViewNotice", sourceLocked: "sourceLockedNotice", sourceInvalid: "sourceInvalidNotice" } as const)[notice])}</AlertDescription></Alert>}
    {viewOnly && <Alert><AlertDescription>{viewOnly}</AlertDescription></Alert>}
    {lens}
    <div {...phoneListFlat}>
      <ListToolbar tenantId={tenantId} objectType={objectType} fields={parts.fields} sorts={parts.sorts} columns={parts.available} visibleColumns={parts.visible} related={related}
        views={views} currentView={current} modified={modified} writable={writable} searchLabel={copy.searchLabel} searchPlaceholder={copy.searchPlaceholder} phoneSearchPlaceholder={t("phoneSearchPlaceholder", { type: objectType === "company" ? "organization" : "person" })} sourceAccess={sourceAccess} leading={toolbarExtra} peopleTags={peopleTags} />
      <div className="mt-3 space-y-3"><ListResults>
        {rows.length ? <RecordGrid tenantId={tenantId} objectType={objectType} columns={parts.gridColumns} rows={rows} density={state.density} label={title} nameLabel={t("name")} writable={writable} />
          : <EmptyState solid className="min-h-[280px]" icon={Icon} illustration={filtered ? "emptySearch" : objectType === "person" ? "emptyPeople" : "emptyList"} headingLevel={2} title={filtered ? copy.noMatch : page > 1 ? copy.pageEmpty : copy.emptyTitle}
            description={filtered ? t("tryAnotherSearchOrRemoveFilters") : page > 1 ? t("returnToTheFirstPage") : copy.emptyDescription}
            action={filtered || page > 1 ? <Button variant="outline" asChild><Link href={base}>{t("resetView")}</Link></Button> : writable ? create : undefined} />}
      </ListResults>
      <RecordPagination base={base} params={query} page={page} total={total} label={copy.pages} /></div>
    </div>
    <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground max-lg:hidden"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{copy.privacy}</p>
  </PhoneListHead></ListState>;
}
