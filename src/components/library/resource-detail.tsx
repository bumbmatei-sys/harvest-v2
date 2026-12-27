/** Harvest-owned composition, no kit code: PhoneDetailHeader (button-group15), the shared DropdownMenu, Button and FileViewer around the founder's drawing offline-reader `file`. Notes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Ellipsis } from "lucide-react";

import { FileCover } from "@/components/files/file-cover";
import { MemberFileViewer } from "@/components/files/member-file-viewer";
import { SaveOffline, useSavedCopy } from "@/components/files/saved-copy";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { fileBytes, filePicture } from "@/lib/member-files";
import { isPdf, resourceSourceHref, type MyResource } from "@/lib/my-resources";
import { forgetOtherPeople } from "@/lib/offline-files";
import { goUp } from "@/lib/go-up";

/** A file this small is read when its screen opens, to draw its first page and count its pages. */
const previewBytes = 25 * 1024 * 1024;

/** The phone top bar of a file's screen: back to the files, and the way to the course or product it belongs to. */
export function ResourceDetailHeader({ resource }: { resource: MyResource }) {
  const t = useTranslations("Library"), router = useRouter();
  return <div className="phone-header-curve phone-header-pin w-full lg:hidden"><PhoneDetailHeader title="" backLabel={t("back")} onBack={() => goUp(router, "/account/resources")} testId="resource-detail-header"
    action={<DropdownMenu>
      <DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")}><Ellipsis aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem asChild className="min-h-11"><Link href={resourceSourceHref(resource)} prefetch={false}>{t(resource.source === "lesson" ? "openCourse" : "openProduct")}</Link></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>} /></div>;
}

/**
 * One file full screen: its cover (the item's own, else the PDF's first page), name, ministry, type and pages, then "Open" and "Save offline".
 * It opens inside Harvest and is never handed over as a file; a saved copy stays in the app and opens without internet.
 */
export function ResourceDetail({ resource, user }: { resource: MyResource; user: string }) {
  const t = useTranslations("Library"), state = useSavedCopy(resource);
  const [picture, setPicture] = useState<{ cover?: string; pages?: number }>({}), [viewing, setViewing] = useState(false);
  useEffect(() => { void forgetOtherPeople(user); }, [user]);
  useEffect(() => {
    let live = true;
    void (async () => {
      const body = isPdf(resource) && (resource.size ?? 0) <= previewBytes ? await fileBytes(resource) : null;
      const drawn = await filePicture(resource, body);
      if (live) setPicture(drawn);
    })().catch(() => {});
    return () => { live = false; };
  }, [resource]);
  const cover = state.copy?.cover ?? picture.cover, pages = state.copy?.pages ?? picture.pages;
  return <div className="mx-auto flex w-full max-w-md flex-col items-center pb-40 text-center max-lg:pt-6 lg:pb-0" data-resource-detail={resource.key} data-unified-phone="">
    <FileCover resource={resource} cover={cover} size="big" />
    <h1 className="mt-6 text-2xl font-bold tracking-tight break-words">{resource.title}</h1>
    {resource.ministry && <p className="mt-1 text-muted-foreground">{resource.ministry}</p>}
    {isPdf(resource) && <p className="mt-0.5 text-sm text-muted-foreground">{pages ? t("pdfPages", { count: pages }) : t("pdfOnly")}</p>}
    <div className="fixed inset-x-0 bottom-0 z-20 grid gap-2.5 px-4 pt-3 pb-[calc(1.125rem+env(safe-area-inset-bottom))] lg:static lg:mt-8 lg:w-80 lg:p-0" data-resource-actions="">
      <Button type="button" className="min-h-13 w-full rounded-full text-base" onClick={() => setViewing(true)}>{t("open")}</Button>
      <SaveOffline state={state} name={resource.title} variant="full" />
    </div>
    {viewing && <MemberFileViewer file={{ ...resource, name: resource.title }} onClose={() => setViewing(false)} />}
  </div>;
}
