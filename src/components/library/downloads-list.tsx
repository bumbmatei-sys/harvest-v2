/** Harvest-owned composition, no kit code: the tables12 search InputGroup, ChipRow (product-list5), PhoneItemList (list-block13) with a ghost icon Button per row, the stock Alert and the shared EmptyState (empty-state15). Notes: docs/ui-sources.md, Harvest Mobile FA-7. */
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { HardDriveDownload, Trash2 } from "lucide-react";

import { EmptyState } from "@/components/empty-state";
import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { resourceHref } from "@/lib/my-resources";
import { forgetOtherPeople, pruneOfflineFiles, removeOfflineFile, type OfflineFile } from "@/lib/offline-files";
import { ResourceFilters, matchesResource, type KindFilter } from "./resources-list";
import { ResourceIcon, useOfflineSupported, useSizeText } from "./resource-parts";

/**
 * Library > Downloads (Harvest Mobile FA-7): the files saved on this device, how many and how much space, search and type filter, each row opening
 * its resource and a Remove button that deletes only the device copy. Copies of resources the person can no longer open (`available` is their
 * current Library) are deleted when the screen opens.
 */
export function DownloadsList({ available, user, query, onQuery }: { available: string[]; user: string; query: string; onQuery: (value: string) => void }) {
  const t = useTranslations("Library"), size = useSizeText();
  const supported = useOfflineSupported(), [loaded, setFiles] = useState<OfflineFile[] | null>(null);
  const files = supported === false ? [] : loaded;
  const [filter, setFilter] = useState<KindFilter>("all"), [notice, setNotice] = useState("");
  useEffect(() => {
    let live = true;
    if (supported !== true) return;
    forgetOtherPeople(user).then(() => pruneOfflineFiles(user, new Set(available))).then((kept) => { if (live) setFiles(kept); }).catch(() => { if (live) setFiles([]); });
    return () => { live = false; };
  }, [available, user, supported]);
  async function remove(file: OfflineFile) {
    await removeOfflineFile(user, file.key).catch(() => {});
    setFiles((current) => current?.filter((item) => item.key !== file.key) ?? null);
    setNotice(t("removed"));
  }

  if (!files) return <div aria-busy="true" className="space-y-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div>;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const visible = files.filter((file) => matchesResource(file, filter, query));
  return <div className="space-y-4" data-library-downloads="">
    <div className="flex items-center gap-3 border-b pb-4" data-downloads-summary="">
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground"><HardDriveDownload className="size-[18px]" /></span>
      <div className="min-w-0">
        <p className="font-medium">{t("savedCount", { count: files.length })}</p>
        {files.length > 0 && <p className="text-sm text-muted-foreground">{t("savedSize", { size: size(total) })}</p>}
      </div>
    </div>
    {!supported && <Alert role="status"><AlertDescription>{t("unsupported")}</AlertDescription></Alert>}
    <p className="sr-only" aria-live="polite">{notice}</p>
    {files.length === 0
      ? <EmptyState illustration="emptyFiles" title={t("noDownloads")} description={supported ? t("noDownloadsDescription") : undefined} headingLevel={2}
        action={<Button asChild className="min-h-11"><Link href="/account/resources" prefetch={false}>{t("browseResources")}</Link></Button>} />
      : <>
        <ResourceFilters query={query} onQuery={onQuery} filter={filter} onFilter={setFilter} placeholder={t("searchDownloads")} />
        {visible.length
          ? <PhoneItemList flat className="pt-2 [&_[data-slot=item]]:px-0" label={t("downloadsTitle")} items={visible.map((file) => ({
            id: file.key, icon: <ResourceIcon resource={file} />, title: file.name, href: resourceHref(file), openLabel: t("openNamed", { name: file.name }),
            meta: t("line", { item: file.itemTitle, size: size(file.size) }), data: { "data-download": file.key },
            actions: <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("removeNamed", { name: file.name })} onClick={() => void remove(file)}>
              <Trash2 aria-hidden="true" /></Button>,
          }))} />
          : <EmptyState illustration="emptySearch" title={t("noMatch")} headingLevel={2} size="compact" />}
      </>}
  </div>;
}
