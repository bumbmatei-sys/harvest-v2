"use client";
import Link from "next/link";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { ArrowLeft, CheckCheck, Ellipsis, Mail, Trash2, User } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useCrmRequest } from "@/components/crm/request";
import { EmptyState } from "@/components/empty-state";
import type { BioMessageRow } from "@/server/link-in-bio";
import { useServerRows } from "@/hooks/use-server-rows";

/** Messages sent from the page: newest first, kept 90 days. Replying opens the owner's own mail program; Harvest sends nothing. */
export function BioMessages({ tenantId, initial, available }: { tenantId: string; initial: BioMessageRow[]; available: boolean }) {
  const t = useTranslations("LinkInBio.inbox"), format = useFormatter(), moment = useMoment(), request = useCrmRequest();
  const [rows, setRows] = useServerRows(initial), [error, setError] = useState(""), [removing, setRemoving] = useState<BioMessageRow | null>(null);
  const base = `/api/workspaces/${tenantId}/link-in-bio/messages`;
  async function toggle(row: BioMessageRow) {
    const status = row.status === "new" ? "handled" : "new";
    const result = await request<{ id: string }>(`${base}/${row.id}`, { method: "PATCH", body: { status } });
    if (result.ok) setRows((list) => list.map((r) => r.id === row.id ? { ...r, status } : r)); else setError(result.error);
  }
  async function remove(row: BioMessageRow) {
    const result = await request<{ id: string }>(`${base}/${row.id}`, { method: "DELETE" });
    if (result.ok) setRows((list) => list.filter((r) => r.id !== row.id)); else setError(result.error);
    setRemoving(null);
  }
  return <div className="min-w-0 space-y-4" data-bio-messages>
    {/* Phones have the header's round Back; a second one here would repeat it. */}
    <header className="space-y-2"><Button asChild variant="ghost" className="-ms-3 min-h-11 max-lg:hidden"><Link href={`/workspaces/${tenantId}/link-in-bio`}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" />{t("back")}</Link></Button>
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1><p className="text-sm text-muted-foreground">{t("retention")}</p></header>
    {!available && <Alert role="status"><AlertDescription>{t("off")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {rows.length === 0 ? <EmptyState illustration="emptyMessages" title={t("empty")} description={t("emptyBody")} />
      : <ul className="space-y-3">{rows.map((row) => <li key={row.id} data-bio-message={row.id}><Card><CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2"><span className="font-medium break-words">{t("from", { name: row.name })}</span>
          <StatusBadge tone={row.status === "new" ? "info" : "neutral"} label={t(row.status)} dot /><Badge variant="outline">{t(row.createdContact ? "newPerson" : "knownPerson")}</Badge></div>
        <p className="whitespace-pre-line break-words text-sm">{row.body}</p>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>{row.email}</span><span>{t("received", { when: moment(new Date(row.createdAt), { dateStyle: "medium", timeStyle: "short" }) })}</span><span>{t("expires", { when: format.dateTime(new Date(row.expiresAt), { dateStyle: "medium" }) })}</span></p>
        <div className="flex items-center gap-2">
          <Button asChild className="min-h-11 rounded-full px-5"><a href={`mailto:${row.email}`}><Mail aria-hidden="true" />{t("reply")}</a></Button>
          <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more", { name: row.name })} className="dark:before:bg-accent"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56" sheetTitle={t("from", { name: row.name })}>
              <DropdownMenuItem asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/contacts/${row.contactId}`}><User aria-hidden="true" />{t("person")}</Link></DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" onSelect={() => void toggle(row)}><CheckCheck aria-hidden="true" />{t(row.status === "new" ? "markHandled" : "markNew")}</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => setRemoving(row)}><Trash2 aria-hidden="true" />{t("delete")}</DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu>
        </div></CardContent></Card></li>)}</ul>}
    <ConfirmDialog tone="destructive" open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }} title={t("deleteTitle")} description={t("deleteBody")} cancelLabel={t("keep")} confirmLabel={t("delete")} onConfirm={() => removing ? remove(removing) : undefined} />
  </div>;
}
