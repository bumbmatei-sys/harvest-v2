/** Harvest-owned composition of the phone drawer and installed shadcn Button: a shared document's "Pages", "Save as PDF" and "…". No new kit code. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Ellipsis, FileText, FolderClosed, Share } from "lucide-react";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Button } from "@/components/ui/button";

export function SharedDocMenu() {
  const t = useTranslations("Docs"), common = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false), [link, setLink] = useState("");
  return <>
    <PhoneSheet open={open} onOpenChange={setOpen}>
      <PhoneSheetTrigger asChild><Button type="button" variant="secondary" size="icon" data-round="" className="size-11 shrink-0 rounded-full bg-card shadow-soft dark:bg-[color-mix(in_srgb,var(--foreground)_12%,var(--card))]" aria-label={t("sharedMore")}><Ellipsis aria-hidden="true" /></Button></PhoneSheetTrigger>
      <PhoneSheetContent title={t("sharedMore")} closeLabel={common("phoneBack")}>
        <button type="button" className={phoneSheetOption} onClick={() => { setOpen(false); setLink(window.location.href); }}><Share aria-hidden="true" />{t("sharedShare")}</button>
      </PhoneSheetContent>
    </PhoneSheet>
    <ShareLinkDialog open={Boolean(link)} onOpenChange={(next) => { if (!next) setLink(""); }} link={link} title={t("sharedShare")} />
  </>;
}

const action = "shadow-soft min-h-13 flex-1 rounded-full bg-card text-base";

/** "Pages" only where there is more than one. */
export function SharedDocActions({ pages, current }: { pages: { id: string; title: string }[]; current: string }) {
  const t = useTranslations("Docs"), common = useTranslations("ComponentsAppShell");
  const [open, setOpen] = useState(false);
  return <>
    {pages.length > 1 && <Button type="button" variant="outline" data-round="" className={action} onClick={() => setOpen(true)}><FolderClosed aria-hidden="true" />{t("pages")}</Button>}
    <Button type="button" variant="outline" data-round="" className={action} onClick={() => window.print()}><FileText aria-hidden="true" />{t("sharedPdf")}</Button>
    <PhoneSheet open={open} onOpenChange={setOpen}>
      {open && <PhoneSheetContent fit title={t("pages")} closeLabel={common("phoneBack")} className="overflow-y-auto">
        <nav aria-label={t("pages")} className="flex flex-col">{pages.map((page) => <Link key={page.id} href={`?page=${page.id}`} className={phoneSheetOption} aria-current={page.id === current ? "page" : undefined} onClick={() => setOpen(false)}>
          {page.id === current ? <Check aria-hidden="true" /> : <FileText aria-hidden="true" />}<span className="min-w-0 truncate">{page.title || t("untitled")}</span></Link>)}</nav>
      </PhoneSheetContent>}
    </PhoneSheet>
  </>;
}
