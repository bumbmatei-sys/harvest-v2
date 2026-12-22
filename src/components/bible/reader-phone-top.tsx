/** Harvest-owned composition of the shared free phone header, shadcn Button and the list header's ••• sheet (PhoneMoreSheet); no new kit code. Layout: docs/design/reference/navigation/nav-reference.html (Bible). Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Search, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";

/** The reader's phone top, as every tool screen: "Bible ▾" with the bell and photo, then Search Scripture and •••. The title opens Read and Saved. */
export function ReaderPhoneTop({ phone, searchHref, onSettings }: { phone: FreePhoneProps; searchHref: string; onSettings: () => void }) {
  const t = useTranslations("Bible");
  return <div data-reader-phone-top="" data-unified-phone="" className="border-b border-[var(--hv-line)] bg-[var(--hv-header)] [:root[data-phone-curve]_&]:border-b-0 px-[17px] pt-[13px] pb-3 text-foreground lg:hidden">
    <FreePhoneHeader {...phone} />
    <div className="mt-1 flex items-center gap-[7px]">
      <Button asChild variant="secondary" className="h-[45px] min-w-0 flex-1 justify-start gap-2.5 rounded-[13px] bg-[var(--hv-search-fill,var(--muted))] px-3 text-[15px] font-normal text-muted-foreground shadow-none">
        <Link href={searchHref} prefetch={false} data-reader-search="" aria-label={t("search")}><Search aria-hidden="true" className="size-5" /><span className="truncate">{t("searchScripture")}</span></Link>
      </Button>
      <PhoneMoreSheet title={t("title")} label={t("more")} actions={[
        { id: "settings", label: t("fontsAndSettings"), icon: Type, onSelect: onSettings },
      ]} />
    </div>
  </div>;
}

/** The line above the text: the chapter (opens the book and chapter picker) and the version as a small pill (opens the version picker). */
export function ReaderPhoneReference({ label, chooseLabel, chapterHref, version, versionsHref }: { label: string; chooseLabel: string; chapterHref: string; version: string; versionsHref: string }) {
  const t = useTranslations("Bible");
  return <div data-reader-reference="" className="flex items-center justify-between gap-3 pt-2.5 pb-2 font-sans lg:hidden">
    <Link href={chapterHref} prefetch={false} aria-label={chooseLabel} data-reader-heading="" className="flex min-h-11 min-w-0 items-center text-[17px] font-semibold outline-none focus-visible:underline"><span className="truncate">{label}</span></Link>
    <Button asChild variant="outline" className="h-11 rounded-full border-[var(--reading-border,var(--border))] bg-transparent px-4 text-xs font-semibold text-[var(--reading-fg,var(--foreground))] shadow-none">
      <Link href={versionsHref} prefetch={false} aria-label={t("versionPill", { version })} data-reader-version="">{version}</Link>
    </Button>
  </div>;
}
