"use client";
import { useId, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronDown, Paperclip } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { MailBody } from "@/components/office/mail/mail-body";
import { previewText } from "@/lib/office/mail-text";
import { avatarTone } from "@/lib/avatar-tone";
import { memberInitials } from "@/lib/community-members";
import { fileSize, type Message } from "@/lib/office/mail";

/** One message of a conversation: folded to a line, or open with its recipients, content and attachments. */
export function MailMessage({ message, open, onToggle }: { message: Message; open: boolean; onToggle: () => void }) {
  const t = useTranslations("OfficeMail.thread"), format = useFormatter();
  const [details, setDetails] = useState(false);
  const panel = useId();
  const name = message.fromName || message.from;
  const when = message.date && Number.isFinite(Date.parse(message.date)) ? format.dateTime(new Date(message.date), { dateStyle: "medium", timeStyle: "short" }) : null;
  const snippet = previewText(message.body, message.html);
  return <article className="py-3" data-testid="message" data-open={open}>
    <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} className="flex min-h-11 w-full items-center gap-3 rounded-md text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <Avatar className="size-9 shrink-0" aria-hidden="true" data-avatar-tone={avatarTone(message.from)}><AvatarFallback className="text-xs">{memberInitials(name)}</AvatarFallback></Avatar>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-sm font-semibold" data-testid="message-from">{name}</span>
          {when && <time dateTime={message.date} className="shrink-0 text-xs text-muted-foreground">{when}</time>}</span>
        {!open && <span className="block truncate text-xs text-muted-foreground">{snippet}</span>}
      </span>
    </button>
    {open && <div id={panel} className="ps-12">
      <Button type="button" variant="ghost" size="responsive" className="-ms-2 h-auto min-h-11 max-w-full gap-1 px-2 text-xs font-normal text-muted-foreground lg:min-h-8" aria-expanded={details} onClick={() => setDetails(!details)}>
        <span className="truncate">{t("toLine", { people: message.to.join(", ") })}</span><ChevronDown className={details ? "size-3.5 rotate-180" : "size-3.5"} aria-hidden="true" /></Button>
      {details && <dl className="mb-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-xs" data-testid="message-details">
        <dt className="text-muted-foreground">{t("from")}</dt><dd className="break-words">{message.from}</dd>
        <dt className="text-muted-foreground">{t("to")}</dt><dd className="break-words">{message.to.join(", ")}</dd>
        {message.cc?.length ? <><dt className="text-muted-foreground">{t("cc")}</dt><dd className="break-words">{message.cc.join(", ")}</dd></> : null}
      </dl>}
      <MailBody message={message} />
      {message.attachments?.length ? <ul className="mt-3 flex flex-wrap gap-2" aria-label={t("attachments")}>
        {message.attachments.map((file) => <li key={file.ref} className="flex min-h-11 max-w-full items-center gap-2 rounded-xl border px-3 py-2" data-testid="attachment">
          <Paperclip className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0"><span className="block truncate text-sm">{file.name}</span><span className="block text-xs text-muted-foreground">{fileSize(file.size)}</span></span></li>)}
      </ul> : null}
    </div>}
  </article>;
}
