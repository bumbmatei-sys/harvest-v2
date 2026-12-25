/** Harvest-owned composition of the phone drawer and installed shadcn Button and DropdownMenu: a shared document's "Pages", "Save as PDF" and "…". No new kit code. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Ellipsis, FileText, FolderClosed, Share } from "lucide-react";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export function SharedDocMenu() {
  const t = useTranslations("Docs");
  const [link, setLink] = useState("");
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button type="button" variant="secondary" size="icon" data-round="" className="size-11 shrink-0 rounded-full bg-card shadow-soft" aria-label={t("sharedMore")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48"><DropdownMenuItem className="min-h-11" onSelect={() => setLink(window.location.href)}><Share aria-hidden="true" />{t("sharedShare")}</DropdownMenuItem></DropdownMenuContent>
    </DropdownMenu>
    <ShareLinkDialog open={Boolean(link)} onOpenChange={(open) => { if (!open) setLink(""); }} link={link} title={t("sharedShare")} />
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
