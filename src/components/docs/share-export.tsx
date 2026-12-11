"use client";
import { useTranslations } from "next-intl";
import { CalendarClock, FileCode2, FileDown, FileText, FileType2, Globe, Printer, Radio, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { exportHref, printHref, type ExportScope } from "@/components/docs/panels/export-panel";
import { cn } from "@/lib/utils";

export type ShareExportAction = "shareAdmins" | "shareWeb" | "scheduleBlog";

/**
 * The options behind the doc menu's one "Share / Export" item (founder's layout, 4 Dec 2026), for the entire doc or the open page: share with other
 * admins (permissions), share on the web (public link), the two not-yet-available destinations shown disabled as Coming soon, and the file exports.
 * Rendered in the desktop menu's fly-out and in the phone menu's drawer, so the two never drift apart.
 */
export function ShareExportOptions({ tenantId, docId, pageId, scope, blogOffered, itemClass, onAction, onDone }: {
  tenantId: string; docId: string; pageId: string; scope: ExportScope; blogOffered: boolean; itemClass: string; onAction: (action: ShareExportAction, scope: ExportScope) => void; onDone: () => void;
}) {
  const t = useTranslations("Docs");
  const icon = "size-4 text-muted-foreground";
  const action = (a: ShareExportAction, Icon: typeof Globe, label: string) => <button type="button" className={itemClass} onClick={() => { onDone(); onAction(a, scope); }}><Icon className={icon} aria-hidden="true" />{label}</button>;
  const soon = (Icon: typeof Globe, label: string) => <button type="button" disabled aria-disabled="true" className={cn(itemClass, "justify-between opacity-60")} data-coming-soon>
    <span className="flex items-center gap-3"><Icon className={icon} aria-hidden="true" />{label}</span><Badge variant="outline">{t("comingSoon")}</Badge></button>;
  const file = (href: string, Icon: typeof Globe, label: string, download: boolean) => <a className={itemClass} href={href} {...(download ? { download: true } : { target: "_blank", rel: "noopener" })} onClick={onDone}><Icon className={icon} aria-hidden="true" />{label}</a>;
  return <div className="flex flex-col" data-share-export={scope}>
    {action("shareAdmins", Users, t("shareWithAdmins"))}
    {action("shareWeb", Globe, t("shareOnWeb"))}
    {soon(Radio, t("shareToLivestream"))}
    {scope === "page" && blogOffered ? action("scheduleBlog", CalendarClock, t("scheduleAsBlog")) : soon(CalendarClock, t("scheduleAsBlog"))}
    <div className="my-1 border-t" role="separator" />
    {file(exportHref(tenantId, docId, scope, pageId, "docx"), FileType2, t("exportWord"), true)}
    {file(printHref(tenantId, docId, scope, pageId, true), FileDown, t("exportPdf"), false)}
    {file(exportHref(tenantId, docId, scope, pageId, "markdown"), FileText, t("exportMarkdown"), true)}
    {file(exportHref(tenantId, docId, scope, pageId, "html"), FileCode2, t("exportHtml"), true)}
    {file(printHref(tenantId, docId, scope, pageId), Printer, t("print"), false)}
  </div>;
}
