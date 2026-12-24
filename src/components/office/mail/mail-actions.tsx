/** Harvest-owned: no kit code. The message drawer (the shared menu sheet with its rows in cards), used by the reading bar, a message's own menu and a held row. */
"use client";
import { Archive, Forward, Inbox, Link2, Link2Off, MailCheck, MailOpen, ReplyAll, ShieldAlert, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { MailStar } from "@/components/office/mail/mail-avatar";
import type { Folder } from "@/lib/office/mail";
import { useState } from "react";

export type MailActionSet = {
  unread: boolean; starred: boolean; linked: boolean; onRead: () => void; onStar: () => void;
  onLink: (item: PickerItem) => Promise<string | null>; onUnlink: () => void;
  /** Where this conversation can go from here. */
  moves: readonly Folder[]; onMove: (folder: Folder) => void;
};

const moveRows = { trash: [Trash2, "trash"], archive: [Archive, "archive"], inbox: [Inbox, "toInbox"], spam: [ShieldAlert, "toSpam"] } as const;
const row = "min-h-11";

export function MailActions({ tenantId, title, actions, answer, trigger, open, onOpenChange }: {
  tenantId: string; title: string; actions: MailActionSet;
  /** A message's own menu answers it too. */
  answer?: { disabled: boolean; replyAll?: () => void; forward: () => void };
  /** The button that opens it; without one the menu is opened from outside (a held row). */
  trigger?: React.ReactElement; open?: boolean; onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("OfficeMail.thread"), p = useTranslations("OfficeMail.person");
  const [picking, setPicking] = useState(false);
  return <>
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>{trigger ?? <span aria-hidden="true" className="sr-only" />}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" sheetTitle={title} cards data-testid="mail-actions">
        {answer && <DropdownMenuGroup>
          {answer.replyAll && <DropdownMenuItem className={row} disabled={answer.disabled} onSelect={answer.replyAll}><ReplyAll aria-hidden="true" />{t("replyAll")}</DropdownMenuItem>}
          <DropdownMenuItem className={row} disabled={answer.disabled} onSelect={answer.forward}><Forward aria-hidden="true" />{t("forward")}</DropdownMenuItem>
        </DropdownMenuGroup>}
        <DropdownMenuGroup>
          <DropdownMenuItem className={row} onSelect={actions.onRead} data-testid="action-read">{actions.unread ? <MailCheck aria-hidden="true" /> : <MailOpen aria-hidden="true" />}{actions.unread ? t("markRead") : t("markUnread")}</DropdownMenuItem>
          <DropdownMenuItem className={row} onSelect={actions.onStar} data-testid="action-star"><MailStar on={actions.starred} aria-hidden="true" />{actions.starred ? t("unstar") : t("star")}</DropdownMenuItem>
          {actions.linked ? <DropdownMenuItem className={row} onSelect={actions.onUnlink} data-testid="action-unlink"><Link2Off aria-hidden="true" />{p("unlink")}</DropdownMenuItem>
            : <DropdownMenuItem className={row} onSelect={() => setPicking(true)} data-testid="action-link"><Link2 aria-hidden="true" />{p("link")}</DropdownMenuItem>}
        </DropdownMenuGroup>
        {actions.moves.length > 0 && <DropdownMenuGroup>
          {(["trash", "archive", "inbox", "spam"] as const).filter((folder) => actions.moves.includes(folder)).map((folder) => { const [Icon, label] = moveRows[folder];
            return <DropdownMenuItem key={folder} className={row} onSelect={() => actions.onMove(folder)} data-testid={`action-${folder}`}><Icon aria-hidden="true" />{t(label)}</DropdownMenuItem>; })}
        </DropdownMenuGroup>}
      </DropdownMenuContent>
    </DropdownMenu>
    <Sheet open={picking} onOpenChange={setPicking}>
      <SheetContent side="bottom" fit className="max-h-[80dvh] overflow-y-auto">
        <SheetHeader><SheetTitle>{p("searchTitle")}</SheetTitle><SheetDescription className="sr-only">{p("search")}</SheetDescription></SheetHeader>
        {picking && <div className="px-4 pb-4"><RecordPicker inline endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(found) => ({ id: String(found.id), label: String(found.name) })}
          title={p("searchTitle")} placeholder={p("search")} emptyLabel={p("none")} onSelect={actions.onLink} onDone={() => setPicking(false)} /></div>}
      </SheetContent>
    </Sheet>
  </>;
}
