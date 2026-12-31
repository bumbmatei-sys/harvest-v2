"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Ellipsis, HandHeart, Pencil, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusBadge } from "@/components/status-badge";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FundraisingProgress } from "@/components/fundraising/fundraising-progress";
import { FundraisingFormDialog, GiftDialog, PledgeDialog } from "@/components/fundraising/giving-dialogs";
import { FundraisingRecords } from "@/components/fundraising/fundraising-records";
import { useRequest } from "@/hooks/use-request";
import { fundraisingTone, type FundraisingRow, type GiftRow, type PledgeRow } from "@/lib/fundraising";

type Caps = { manage: boolean; publish: boolean; record: boolean; correct: boolean };
const actionsFor = (status: FundraisingRow["status"]) =>
  status === "draft" ? (["open", "archive"] as const) : status === "published" ? (["close"] as const) : status === "closed" ? (["archive"] as const) : ([] as const);

/**
 * One fundraising campaign: header with status and the Harvest-owned lifecycle actions (open, close, archive; no kit match), the goal, raised and pledged
 * tiles, and (owners and admins) the Gifts and Pledges card with the record, correct, accept and cancel actions. Every mutation goes to the fundraising API
 * and then refreshes the server data. On a phone (Harvest Mobile M4c, prototype fundraiserDetail) it is a full-screen detail: the header pill names the
 * kind ("Fundraiser") and holds Edit and the lifecycle actions in a More menu; the page opens on the tall cover band, then the name and story.
 */
export function FundraisingDetail({ tenantId, row, pledges, gifts, can, publicPage = null }: { tenantId: string; row: FundraisingRow; pledges: PledgeRow[] | null; gifts: GiftRow[] | null; can: Caps;
  /** The "Public page" section (owners and admins), rendered by the page so its server data stays there. */
  publicPage?: React.ReactNode }) {
  const t = useTranslations("Fundraising"), router = useRouter(), request = useRequest();
  const [error, setError] = useState(""), [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<"open" | "close" | "archive" | null>(null);
  const endpoint = `/api/workspaces/${tenantId}/fundraising/${row.id}`, refresh = () => router.refresh();
  const takesGifts = row.status !== "archived", takesPledges = row.status === "draft" || row.status === "published";

  async function patch(body: Record<string, unknown>) {
    const result = await request(endpoint, { method: "PATCH", body: { version: row.version, ...body } });
    if (!result.ok) return result.error;
    refresh();
  }
  const lifecycle = actionsFor(row.status).filter((action) => action === "open" ? can.publish : can.manage);
  const recordGift = can.record && takesGifts && gifts ? <GiftDialog tenantId={tenantId} endpoint={endpoint} currency={row.currency} pledges={pledges ?? []} onSaved={refresh}
    trigger={<Button type="button" size="sm" className="max-lg:min-h-11"><Plus aria-hidden="true" />{t("recordGift")}</Button>} /> : null;
  const recordPledge = can.record && takesPledges ? <PledgeDialog tenantId={tenantId} endpoint={endpoint} currency={row.currency} onSaved={refresh}
    trigger={<Button type="button" size="sm" variant="outline" className="max-lg:min-h-11"><Plus aria-hidden="true" />{t("recordPledge")}</Button>} /> : null;

  const editable = can.manage && row.status !== "archived";
  const status = <StatusBadge tone={fundraisingTone(row.status)} label={t(`statuses.${row.status}`)} dot />;

  return <div className="min-w-0 space-y-6" data-phone-heading={t("phoneKind")}>
    {(editable || lifecycle.length > 0) && <ShellHeaderPortal><div className="ms-auto flex lg:hidden">
      <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")} data-fundraiser-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {editable && <DropdownMenuItem className="min-h-11" onSelect={() => setEditing(true)}><Pencil aria-hidden="true" />{t("edit")}</DropdownMenuItem>}
          {lifecycle.map((action) => <DropdownMenuItem key={action} className="min-h-11" onSelect={() => setConfirming(action)}>{t(action)}</DropdownMenuItem>)}
        </DropdownMenuContent></DropdownMenu>
    </div></ShellHeaderPortal>}
    <Button asChild variant="ghost" className="-ms-3 min-h-11 lg:min-h-9 [[data-phone-shell]_&]:max-lg:hidden"><Link href={`/workspaces/${tenantId}/giving/fundraising`}><ArrowLeft aria-hidden="true" />{t("back")}</Link></Button>
    {/* The prototype's tall cover band (list-block22 card cover, as the phone list), phones only. */}
    <div aria-hidden="true" data-fundraiser-cover="" className="relative hidden h-40 items-center justify-center overflow-hidden rounded-2xl border bg-muted text-muted-foreground [[data-phone-shell]_&]:max-lg:flex">
      <HandHeart className="size-9 stroke-[1.2]" /></div>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2"><h1 data-phone-keep="" className="break-words text-page-title font-semibold tracking-tight">{row.title}</h1>
          {status}</div>
        {row.campaignName && <p className="text-sm text-muted-foreground">{t("linkedCampaign", { name: row.campaignName })}</p>}
        {row.summary && <p data-phone-keep="" className="max-w-prose whitespace-pre-line text-sm">{row.summary}</p>}
      </div>
      <div className="flex flex-wrap gap-2 [[data-phone-shell]_&]:max-lg:hidden">
        {editable && <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setEditing(true)}><Pencil aria-hidden="true" />{t("edit")}</Button>}
        {lifecycle.map((action) => <Button key={action} type="button" variant={action === "open" ? "default" : "outline"} className="min-h-11 lg:min-h-9" onClick={() => setConfirming(action)}>{t(action)}</Button>)}
      </div>
    </div>
    {editable && <FundraisingFormDialog endpoint={`/api/workspaces/${tenantId}/fundraising`} row={row} open={editing} onOpenChange={setEditing} onSaved={() => { setEditing(false); refresh(); }} />}
    <ConfirmDialog open={confirming !== null} onOpenChange={(value) => { if (!value) setConfirming(null); }} tone="neutral" title={confirming ? t(confirming) : ""}
      description={confirming ? t(`${confirming}Confirm`) : undefined} confirmLabel={t("confirmAction")} cancelLabel={t("cancel")}
      onConfirm={async () => { if (!confirming) return; const problem = await patch({ action: confirming }); if (problem) return problem; setConfirming(null); }} />
    <div className="space-y-3"><FundraisingProgress row={row} /><p className="text-xs text-muted-foreground">{t("recordOnly")}</p></div>
    {publicPage}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {gifts && pledges && <FundraisingRecords row={row} endpoint={endpoint} gifts={gifts} pledges={pledges} canRecord={can.record} canCorrect={can.correct}
      onChanged={refresh} onError={setError} actions={<>{recordPledge}{recordGift}</>} />}
  </div>;
}
