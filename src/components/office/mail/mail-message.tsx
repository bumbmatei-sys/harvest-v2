/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail-display.tsx; code written for Harvest, no kit code copied. Arranged to the founder-approved email drawing (23 Dec 2026). Harvest notes: docs/ui-sources.md. */
"use client";
import { useId, useState } from "react";
import { ChevronDown, MoreHorizontal, Reply } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FileKind, MailAvatar } from "@/components/office/mail/mail-avatar";
import { MailBody } from "@/components/office/mail/mail-body";
import { previewText } from "@/lib/office/mail-text";
import { displayName, firstName, isSelf, parseSender, shortDate } from "@/lib/office/mail-people";
import { fileSize, type Message } from "@/lib/office/mail";

/** One message of a conversation as a card: closed to a line, or open with who it went to, its text and its files. */
export function MailMessage({ message, self, names, open, onToggle, actions }: { message: Message; self?: string; /** Names known from the conversation, by address. */ names?: Record<string, string>; open: boolean; onToggle: () => void;
  /** Phones: the sender's address under the name and, on the card itself, Reply and a menu for this message. */
  actions?: { disabled: boolean; onReply: () => void; /** The message drawer behind its button. */ menu: (trigger: React.ReactElement) => React.ReactNode } }) {
  const t = useTranslations("OfficeMail.thread"), format = useFormatter();
  const panel = useId(), [details, setDetails] = useState(false);
  const you = t("you");
  const sender = parseSender(message.from, message.fromName), name = isSelf(sender, self) ? you : displayName(sender);
  const date = message.date && Number.isFinite(Date.parse(message.date)) ? new Date(message.date) : null;
  const to = message.to.map((value) => parseSender(value)), cc = (message.cc ?? []).map((value) => parseSender(value));
  const called = [...to, ...cc].map((person) => isSelf(person, self) ? t(actions ? "toMe" : "toYou") : firstName({ ...person, name: person.name || names?.[person.address.toLowerCase()] || "" }));
  const people = called.length > 1 ? t("andPeople", { first: called.slice(0, -1).join(", "), last: called.at(-1)! }) : called[0] ?? "";
  const full = (list: typeof to) => list.map((person) => person.name && person.name !== person.address ? `${person.name} <${person.address}>` : person.address).join(", ");
  const time = date && <time dateTime={message.date} className="shrink-0 self-start pt-1 text-[13px] text-muted-foreground">{format.dateTime(date, shortDate(date))}</time>;
  const card = actions && open;
  const act = "size-11 rounded-full";
  // Who it went to, on one line; it opens the full addresses. It sits directly under the lines above; only its tap area reaches further down.
  const toLine = <Button type="button" variant="ghost" className={cn("relative z-10 ms-[54px] flex w-fit h-auto min-h-11 items-start justify-start gap-1 px-0 pt-0 has-[>svg]:px-0 text-[13px] font-normal text-muted-foreground hover:bg-transparent",
    card ? "-mb-[26px] max-w-[calc(100%-54px)]" : "-mt-[22px] -mb-4 max-w-[calc(100%-54px)] lg:min-h-8")} aria-expanded={details} onClick={() => setDetails(!details)} data-testid="message-details">
    <span className="truncate">{people ? t(actions ? "toLabel" : "toNames", { people }) : t("details")}</span><ChevronDown className={details ? "rotate-180" : undefined} aria-hidden="true" /></Button>;
  return <article className={cn("rounded-[20px] border bg-card py-3 shadow-soft", actions ? "px-3" : "px-4")} data-testid="message" data-open={open}>
    <div className={cn("flex gap-3", card ? "items-start" : "items-center")}>
      <div className="flex min-w-0 flex-1 flex-col">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} className={cn("flex min-h-11 min-w-0 gap-3 rounded-md text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", card ? "-mb-1.5 items-start" : "items-center")}>
        <MailAvatar label={isSelf(sender, self) ? you : displayName(sender)} self={isSelf(sender, self)} className={open ? "size-[42px] text-sm" : "size-9 text-xs"} />
        <span className={open ? "min-w-0 flex-1 self-start" : "min-w-0 flex-1"}>
          <span className={cn("block truncate text-[15px] font-semibold leading-5", open && !card && "pt-0.5")} data-testid="message-from">{name}</span>
          {card && sender.address !== name && <span className="block truncate text-[13px] leading-[18px] text-muted-foreground" data-testid="message-address">{sender.address}</span>}
          {!open && <span className="block truncate text-[13px] text-muted-foreground">{previewText(message.body, message.html)}</span>}
        </span>
        {!card && time}
      </button>
      {card && toLine}
      </div>
      {card && <div className="flex shrink-0 flex-col items-end" data-density="comfortable">
        {time}
        <div className="-me-1.5 flex">
          <Button type="button" variant="ghost" size="icon" className={act} aria-label={t("reply")} disabled={actions.disabled} onClick={actions.onReply} data-testid="message-reply"><Reply aria-hidden="true" /></Button>
          {actions.menu(<Button type="button" variant="ghost" size="icon" className={act} aria-label={t("messageActions")} data-testid="message-actions"><MoreHorizontal aria-hidden="true" /></Button>)}
        </div>
      </div>}
    </div>
    {open && <div id={panel}>
      {!card && toLine}
      {details && <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pb-2 text-xs" data-testid="message-recipients">
        <dt className="text-muted-foreground">{t("from")}</dt><dd className="break-words">{full([sender])}</dd>
        <dt className="text-muted-foreground">{t("to")}</dt><dd className="break-words">{full(to)}</dd>
        {cc.length ? <><dt className="text-muted-foreground">{t("cc")}</dt><dd className="break-words">{full(cc)}</dd></> : null}
        {date && <><dt className="text-muted-foreground">{t("date")}</dt><dd>{format.dateTime(date, { dateStyle: "medium", timeStyle: "short" })}</dd></>}
      </dl>}
      <div className={"pt-3 text-base"}><MailBody message={message} /></div>
      {message.attachments?.length ? <ul className="mt-3 flex flex-col gap-2" aria-label={t("attachments")}>{message.attachments.map((file) => <li key={file.ref} className="flex items-center gap-3 rounded-[15px] bg-muted px-3 py-2.5" data-testid="attachment">
        <FileKind name={file.name} mimeType={file.mimeType} className="size-10 rounded-[9px]" /><span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{file.name}</span><span className="block text-[13px] text-muted-foreground">{fileSize(file.size)}</span></span></li>)}</ul> : null}
    </div>}
  </article>;
}
