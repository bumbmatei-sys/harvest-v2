/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/nav.tsx and nav-desktop.tsx; code written for Harvest, no kit code copied. Arranged to the founder-approved email drawing (23 Dec 2026). Harvest notes: docs/ui-sources.md. */
"use client";
import { Archive, Ellipsis, FileText, Folder, Inbox, PenLine, RotateCw, Send, ShieldAlert, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { MailAvatar } from "@/components/office/mail/mail-avatar";
import { ProviderLogo } from "@/components/office/provider-logo";
import { mailboxLabel, type NamedRef, type OfficeConnection } from "@/lib/office/mail";
import { cn } from "@/lib/utils";

export type FolderView = { status: "loading" | "ready" | "error"; items: (NamedRef & { count?: number })[]; account?: { name?: string; address?: string }; draftCount?: number };
/** Where the list is pointed: a provider folder, or the drafts the provider holds. */
export type Place = { kind: "folder"; ref: string | null } | { kind: "drafts" };

const known: Record<string, { key: "inbox" | "sent" | "archive" | "trash" | "spam"; icon: typeof Inbox }> = {
  inbox: { key: "inbox", icon: Inbox }, sent: { key: "sent", icon: Send }, archive: { key: "archive", icon: Archive }, trash: { key: "trash", icon: Trash2 }, spam: { key: "spam", icon: ShieldAlert },
};
const lookup = (folder: NamedRef) => known[folder.ref.toLowerCase()] ?? known[folder.name.toLowerCase()];
const item = "h-11 w-full justify-start gap-3 rounded-xl px-3 font-medium";

/**
 * The folders: the mailbox (name, address, refresh, and Disconnect behind More), then the folders the mailbox has, with their counts, and Drafts when it
 * offers them. A folder the mailbox does not have is not shown. On desktop it sits in the side list under New email; on phones in a bottom sheet.
 */
export function MailFolders({ view, place, onPlace, onRetry, onRefresh, onCompose, connection, draftsAvailable, disconnect, phone = false, only }: {
  view: FolderView; place: Place; onPlace: (place: Place) => void; onRetry: () => void; onRefresh: () => void; /** Desktop: the New email button above the folders. */ onCompose?: () => void;
  connection: OfficeConnection; draftsAvailable: boolean; disconnect: React.ReactNode; phone?: boolean; /** Phones: the folders and the mailbox each have their own sheet. */ only?: "folders" | "account";
}) {
  const t = useTranslations("OfficeMail");
  const platform = connection.platform;
  const current = (ref: string) => place.kind === "folder" && place.ref === ref;
  const name = view.account?.name || (platform ? mailboxLabel[platform] : t("title"));
  const count = (value?: number) => value ? <span className="ms-auto text-[13px] font-semibold text-muted-foreground" data-testid="folder-count">{value}</span> : null;
  const row = (key: string, active: boolean, onClick: () => void, Icon: typeof Inbox, label: string, total: number | undefined, testId: string) => <li key={key}>
    <Button type="button" variant="ghost" className={cn(item, active && (phone ? "bg-muted font-semibold" : "bg-card font-semibold shadow-soft hover:bg-card dark:bg-foreground/10 dark:hover:bg-foreground/10"))} aria-current={active ? "true" : undefined} onClick={onClick} data-testid={testId}>
      <Icon className="size-5 shrink-0" aria-hidden="true" /><span className="min-w-0 truncate">{label}</span>{count(total)}</Button></li>;
  const drafts = draftsAvailable && row("drafts", place.kind === "drafts", () => onPlace({ kind: "drafts" }), FileText, t("folder.drafts"), view.draftCount, "folder-drafts");
  const mark = platform && <ProviderLogo platform={platform} className={phone ? "size-3.5" : "size-5"} label={mailboxLabel[platform]} />;
  // The drawer shows the mailbox by its initials with the provider's mark on them; the narrow side list shows the mark, with the name whole beside it.
  const account = platform && <div className={cn("flex min-h-12 items-center gap-3 px-2", !phone && "flex-wrap justify-end")} data-testid="account-chip" data-health={connection.health}>
    <div className={cn("flex min-w-0 flex-1 items-center gap-3", !phone && "basis-full")}>
      {phone ? <span className="relative shrink-0"><MailAvatar label={name} className="size-11 text-sm" /><span className="absolute -end-1 -bottom-1 grid size-5 place-items-center rounded-full border bg-card">{mark}</span></span>
        : <span className="grid size-8 shrink-0 place-items-center rounded-full border bg-card">{mark}</span>}
      <span className="min-w-0 flex-1"><span className="line-clamp-2 text-sm leading-tight font-semibold break-words" data-testid="account-name">{name}</span>
        {view.account?.address && <span className="block text-[13px] break-all text-muted-foreground" data-testid="account-address">{view.account.address}</span>}</span>
    </div>
    <Button type="button" variant="ghost" size="icon-responsive" aria-label={t("refresh")} onClick={onRefresh} data-testid="refresh"><RotateCw aria-hidden="true" /></Button>
    <Popover>
      <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon-responsive" aria-label={t("account.more")} data-testid="account-more"><Ellipsis aria-hidden="true" /></Button></PopoverTrigger>
      <PopoverContent align="end" className="w-60 space-y-2">
        <p className="text-sm font-medium">{mailboxLabel[platform]}</p>
        {disconnect}
      </PopoverContent>
    </Popover>
  </div>;
  return <nav aria-label={only === "account" ? t("account.label") : t("folders")} className={cn("flex flex-col gap-3", phone ? "px-3 pt-4 pb-4" : "p-3")} data-testid={only === "account" ? "mailbox-pane" : "folder-pane"}>
    {phone && only !== "folders" && account}
    {only !== "account" && <>
    {onCompose && <Button type="button" size="lg" className="h-11 w-full rounded-full" onClick={onCompose} data-testid="compose-new"><PenLine aria-hidden="true" />{t("compose.new")}</Button>}
    {view.status === "loading" && <div className="space-y-2" role="status" aria-busy="true" aria-label={t("loading")}>{[0, 1, 2].map((index) => <Skeleton key={index} className="h-11 w-full" />)}</div>}
    {view.status === "error" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-2">{t("folder.failed")}<Button type="button" variant="outline" size="responsive" onClick={onRetry}>{t("retry")}</Button></AlertDescription></Alert>}
    {view.status === "ready" && <ul className="space-y-0.5">
      {view.items.flatMap((folder, index) => {
        const match = lookup(folder), entry = row(folder.ref, current(folder.ref), () => onPlace({ kind: "folder", ref: folder.ref }), match?.icon ?? Folder, folder.name || t("folder.unnamed"), folder.count, `folder-${folder.ref}`);
        // Drafts stands right under the inbox.
        return index === 0 && drafts ? [entry, drafts] : [entry];
      })}
      {view.items.length === 0 && drafts}
    </ul>}
    </>}
    {!phone && account && <div className="mt-auto border-t pt-3">{account}</div>}
  </nav>;
}
