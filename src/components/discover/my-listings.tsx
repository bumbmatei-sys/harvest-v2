"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Compass, ExternalLink, GraduationCap, Package, UsersRound } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { discoverTypeOrder, type DiscoverType } from "@/lib/discover-taxonomy";
import { discoverListingStatus, languageName, reviewTone, type DiscoverCategory, type OwnListing } from "@/lib/discover-ui";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ListInDiscover } from "./list-in-discover";
import { useServerRows } from "@/hooks/use-server-rows";

type Tab = "all" | DiscoverType;
const typeIcons = { community: UsersRound, course: GraduationCap, product: Package } as const;

/**
 * Public > Discover for the ministry: every community, course and product with where it stands in Discover, and a panel with the shared List in Discover card to change it.
 * Courses and products are also listed from the Publish step of their editor (the same card). A community's switch lives in its own settings and the panel links there.
 */
export function MyListings({ tenantId, initial, canEdit }: { tenantId: string; initial: OwnListing[]; canEdit: boolean }) {
  const t = useTranslations("DiscoverScreens"), [items, setItems] = useServerRows(initial), [tab, setTab] = useState<Tab>("all"), [open, setOpen] = useState<OwnListing | null>(null);
  const counts = { all: items.length, ...Object.fromEntries(discoverTypeOrder.map((type) => [type, items.filter((item) => item.type === type).length])) } as Record<Tab, number>;
  const visible = tab === "all" ? items : items.filter((item) => item.type === tab);
  const columns: DataTableColumn[] = [
    { id: "name", header: t("owner.name"), card: "title" },
    { id: "type", header: t("owner.type"), showFrom: "@md" },
    { id: "status", header: t("owner.status") },
    { id: "category", header: t("owner.category"), showFrom: "@lg" },
    { id: "language", header: t("owner.language"), showFrom: "@lg" },
    { id: "actions", header: t("owner.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const statusBadge = (item: OwnListing) => {
    const { badge } = discoverListingStatus({ eligible: item.published, optIn: item.optIn, listed: item.listed, reviewState: item.review.state, materialChange: item.materialChange });
    return <StatusBadge tone={reviewTone(badge)} label={t(`card.status.${badge}`)} dot />;
  };
  const rows: DataTableRow[] = visible.map((item) => ({ id: `${item.type}:${item.id}`, label: item.name, cells: {
    name: <span className="break-words font-medium">{item.name}</span>,
    type: t(`typeNames.${item.type}`),
    status: statusBadge(item),
    category: item.category ? t(`categories.${item.category as DiscoverCategory}`) : <span className="text-muted-foreground">{t("owner.none")}</span>,
    language: item.language ? languageName(item.language) : <span className="text-muted-foreground">{t("owner.none")}</span>,
    actions: <Button type="button" variant="outline" size="responsive" aria-label={t("owner.manageNamed", { name: item.name })} onClick={() => setOpen(item)}>{t("owner.manage")}</Button>,
  } }));
  const current = open ? items.find((item) => item.type === open.type && item.id === open.id) ?? open : null;
  const tabs = (["all", ...discoverTypeOrder] as const).map((value) => ({ id: value, label: t(`owner.tabs.${value}`) }));
  const empty = <EmptyState icon={Compass} size="compact" title={items.length === 0 ? t("owner.emptyTitle") : t("owner.emptyTab")} description={items.length === 0 ? t("owner.emptyBody") : undefined} />;
  return <>
    {/* Phones: rows with the kind's tile, the name and where it stands; the row opens the same panel. */}
    <div className="space-y-3 lg:hidden" data-listings-phone="">
      <ChipRow label={t("owner.tabsLabel")} labelHidden className="mx-0 px-0" chips={tabs.map((item) => ({ ...item, active: tab === item.id, onSelect: () => setTab(item.id as Tab) }))} />
      {visible.length === 0 ? empty : <PhoneItemList flat label={t("owner.tableLabel")} items={visible.map((item) => { const Icon = typeIcons[item.type];
        return { id: `${item.type}:${item.id}`, icon: <Icon aria-hidden="true" />, title: item.name, onOpen: () => setOpen(item), openLabel: t("owner.manageNamed", { name: item.name }),
          badge: statusBadge(item), meta: t(`typeNames.${item.type}`) }; })} />}
    </div>
    <div className="max-lg:hidden"><DataTable label={t("owner.tableLabel")} columns={columns} rows={rows}
      tabs={{ label: t("owner.tabsLabel"), value: tab, onValueChange: (value) => setTab(value as Tab), items: (["all", ...discoverTypeOrder] as const).map((value) => ({ value, label: t(`owner.tabs.${value}`), count: counts[value] })) }}
      empty={empty} /></div>
    <Sheet open={current !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {current && <>
          <SheetHeader><SheetTitle className="break-words">{current.name}</SheetTitle><SheetDescription>{t(`typeNames.${current.type}`)}</SheetDescription></SheetHeader>
          <div className="px-4 pb-4"><ListInDiscover key={`${current.type}:${current.id}`} tenantId={tenantId} type={current.type} id={current.id} canEdit={canEdit} initial={current}
            managedAt={current.type === "community" ? `/workspaces/${tenantId}/communities/${current.id}/edit` : undefined}
            onChanged={(next) => setItems((all) => all.map((item) => item.type === next.type && item.id === next.id ? next : item))} /></div>
        </>}
      </SheetContent>
    </Sheet>
  </>;
}

/** The "browse Discover" link as a visitor sees it. */
export function BrowseDiscoverLink() {
  const t = useTranslations("DiscoverScreens");
  return <Button asChild variant="outline" size="responsive"><Link href="/discover" prefetch={false}><ExternalLink aria-hidden="true" />{t("owner.browse")}</Link></Button>;
}
