/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/mail/components/mail-display.tsx; code written for Harvest, no kit code copied. Arranged to the founder-approved email drawing (23 Dec 2026). Harvest notes: docs/ui-sources.md. */
"use client";
import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FileKind, MailAvatar } from "@/components/office/mail/mail-avatar";
import { MailBody } from "@/components/office/mail/mail-body";
import { previewText } from "@/lib/office/mail-text";
import { displayName, firstName, isSelf, parseSender, shortDate } from "@/lib/office/mail-people";
import { fileSize, type Message } from "@/lib/office/mail";

/** One message of a conversation as a card: closed to a line, or open with who it went to, its text and its files. */
export function MailMessage({ message, self, names, open, onToggle }: { message: Message; self?: string; /** Names known from the conversation, by address. */ names?: Record<string, string>; open: boolean; onToggle: () => void }) {
  const t = useTranslations("OfficeMail.thread"), format = useFormatter();
  const panel = useId(), [details, setDetails] = useState(false);
  const you = t("you");
  const sender = parseSender(message.from, message.fromName), name = isSelf(sender, self) ? you : displayName(sender);
  const date = message.date && Number.isFinite(Date.parse(message.date)) ? new Date(message.date) : null;
  const to = message.to.map((value) => parseSender(value)), cc = (message.cc ?? []).map((value) => parseSender(value));
  const called = [...to, ...cc].map((person) => isSelf(person, self) ? t("toYou") : firstName({ ...person, name: person.name || names?.[person.address.toLowerCase()] || "" }));
  const people = called.length > 1 ? t("andPeople", { first: called.slice(0, -1).join(", "), last: called.at(-1)! }) : called[0] ?? "";
  const full = (list: typeof to) => list.map((person) => person.name && person.name !== person.address ? `${person.name} <${person.address}>` : person.address).join(", ");
  return <article className="rounded-[20px] border bg-card px-4 py-3 shadow-soft" data-testid="message" data-open={open}>
    <div className="flex items-center gap-3">
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-md text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <MailAvatar label={isSelf(sender, self) ? you : displayName(sender)} self={isSelf(sender, self)} className={open ? "size-[42px] text-sm" : "size-9 text-xs"} />
        <span className={open ? "min-w-0 flex-1 self-start pt-0.5" : "min-w-0 flex-1"}>
          <span className="block truncate text-[15px] font-semibold" data-testid="message-from">{name}</span>
          {!open && <span className="block truncate text-[13px] text-muted-foreground">{previewText(message.body, message.html)}</span>}
        </span>
        {date && <time dateTime={message.date} className="shrink-0 self-start pt-1 text-[13px] text-muted-foreground">{format.dateTime(date, shortDate(date))}</time>}
      </button>
    </div>
    {open && <div id={panel}>
      {/* Who it went to, on one line; it opens the full addresses. */}
      <Button type="button" variant="ghost" className="relative z-10 -mt-[22px] -mb-4 ms-[54px] flex w-fit h-auto min-h-11 max-w-[calc(100%-54px)] items-start justify-start gap-1 px-0 pt-0 has-[>svg]:px-0 text-[13px] font-normal text-muted-foreground hover:bg-transparent lg:min-h-8" aria-expanded={details} onClick={() => setDetails(!details)} data-testid="message-details">
        <span className="truncate">{people ? t("toNames", { people }) : t("details")}</span><ChevronDown className={details ? "rotate-180" : undefined} aria-hidden="true" /></Button>
      {details && <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pb-2 text-xs" data-testid="message-recipients">
        <dt className="text-muted-foreground">{t("from")}</dt><dd className="break-words">{full([sender])}</dd>
        <dt className="text-muted-foreground">{t("to")}</dt><dd className="break-words">{full(to)}</dd>
        {cc.length ? <><dt className="text-muted-foreground">{t("cc")}</dt><dd className="break-words">{full(cc)}</dd></> : null}
        {date && <><dt className="text-muted-foreground">{t("date")}</dt><dd>{format.dateTime(date, { dateStyle: "medium", timeStyle: "short" })}</dd></>}
      </dl>}
      <div className="pt-1 text-base"><MailBody message={message} /></div>
      {message.attachments?.length ? <ul className="mt-3 flex flex-col gap-2" aria-label={t("attachments")}>{message.attachments.map((file) => <li key={file.ref} className="flex items-center gap-3 rounded-[15px] bg-muted px-3 py-2.5" data-testid="attachment">
        <FileKind name={file.name} mimeType={file.mimeType} className="size-10 rounded-[9px]" /><span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{file.name}</span><span className="block text-[13px] text-muted-foreground">{fileSize(file.size)}</span></span></li>)}</ul> : null}
    </div>}
  </article>;
}
