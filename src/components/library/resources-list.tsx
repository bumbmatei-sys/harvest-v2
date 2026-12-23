/** Harvest-owned composition, no kit code: the tables12 search InputGroup, ChipRow (product-list5), PhoneItemList (list-block13) and the shared EmptyState (empty-state15). Notes: docs/ui-sources.md, Harvest Mobile FA-7. */
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";

import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { resourceHref, resourceKind, type MyResource, type ResourceKind } from "@/lib/my-resources";
import { forgetOtherPeople, listOfflineFiles } from "@/lib/offline-files";
import { ResourceIcon, useSizeText } from "./resource-parts";

export type KindFilter = "all" | ResourceKind;
/** Search and type filter shared by Resources and Downloads: name, course or product and lesson, case-insensitive. */
export function matchesResource(resource: Pick<MyResource, "name" | "itemTitle" | "lessonTitle" | "mime">, filter: KindFilter, query: string) {
  const needle = query.trim().toLocaleLowerCase();
  if (filter !== "all" && resourceKind(resource) !== filter) return false;
  return !needle || [resource.name, resource.itemTitle, resource.lessonTitle ?? ""].some((text) => text.toLocaleLowerCase().includes(needle));
}

/** The search box and All / Documents / Media chips of both Library file screens. */
export function ResourceFilters({ query, onQuery, filter, onFilter, placeholder }: { query: string; onQuery: (value: string) => void; filter: KindFilter;
  onFilter: (value: KindFilter) => void; placeholder: string }) {
  const t = useTranslations("Library");
  const chip = (id: KindFilter, label: string) => ({ id, label, active: filter === id, onSelect: () => onFilter(id) });
  return <>
    {/* Phones search from the header band; this box is the desktop's. */}
    <InputGroup className="h-11 rounded-[12px] border-0 bg-[var(--hv-search-fill,var(--muted))] shadow-none max-lg:hidden">
      <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      <InputGroupInput type="search" className="h-11" value={query} onChange={(event) => onQuery(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </InputGroup>
    <ChipRow label={t("filters")} labelHidden chips={[chip("all", t("all")), chip("document", t("documents")), chip("media", t("media"))]} />
  </>;
}

/**
 * Library > Resources (Harvest Mobile FA-7): every file of the person's courses and downloads, searchable, filtered by type, each row opening the
 * full-screen resource. A copy kept on this device is marked on its row.
 */
export function ResourcesList({ resources, user, query, onQuery }: { resources: MyResource[]; user: string; query: string; onQuery: (value: string) => void }) {
  const t = useTranslations("Library"), size = useSizeText();
  const [filter, setFilter] = useState<KindFilter>("all");
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    let live = true;
    forgetOtherPeople(user).then(() => listOfflineFiles(user)).then((files) => { if (live) setSaved(new Set(files.map((file) => file.key))); }).catch(() => {});
    return () => { live = false; };
  }, [user]);
  if (resources.length === 0) return <EmptyState illustration="emptyFiles" title={t("noResources")} description={t("noResourcesDescription")} headingLevel={2}
    action={<Button asChild className="min-h-11"><Link href="/discover" prefetch={false}>{t("explore")}</Link></Button>} />;
  const visible = resources.filter((resource) => matchesResource(resource, filter, query));
  return <div className="space-y-4" data-library-resources="">
    <ResourceFilters query={query} onQuery={onQuery} filter={filter} onFilter={setFilter} placeholder={t("search")} />
    <p className="pt-2 text-sm text-muted-foreground" aria-live="polite">{t("count", { count: visible.length })}</p>
    {visible.length
      ? <PhoneItemList flat className="[&_[data-slot=item]]:px-0" label={t("resourcesTitle")} items={visible.map((resource) => ({
        id: resource.key, icon: <ResourceIcon resource={resource} />, title: resource.name, href: resourceHref(resource), openLabel: t("openNamed", { name: resource.name }),
        badge: saved.has(resource.key) ? <Badge variant="secondary">{t("savedBadge")}</Badge> : undefined,
        meta: resource.size === null ? resource.itemTitle : t("line", { item: resource.itemTitle, size: size(resource.size) }),
        data: { "data-resource": resource.key },
      }))} />
      : <EmptyState illustration="emptySearch" title={t("noMatch")} headingLevel={2} size="compact" />}
  </div>;
}
