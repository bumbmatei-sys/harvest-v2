/** Harvest-owned, to the founder-approved email drawing (23 Dec 2026): one conversation row for the phone and desktop lists, and the day headings. */
"use client";
import { Link2, Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { Button } from "@/components/ui/button";
import { FileKind, MailAvatar, MailStar } from "@/components/office/mail/mail-avatar";
import { threadTime, type ThreadSummary } from "@/lib/office/mail";
import { dayOf, displayName, firstName, isSelf, parseSender, shortDate, type Day, type Person } from "@/lib/office/mail-people";
import { cn } from "@/lib/utils";

/** Who took part: your own messages read "You"; two or more others go by first name. */
export function participants(item: ThreadSummary, self: string | undefined, you: string): { label: string; lead: Person } {
  const people = (item.from ?? []).map((value) => parseSender(value));
  const lead = people.find((person) => !isSelf(person, self) && person.name !== you) ?? people[0] ?? { name: "", address: "" };
  const named = people.map((person, index) => isSelf(person, self) || person.name === you ? you : people.length > 2 && index > 0 ? firstName(person) : displayName(person));
  return { label: [...new Set(named)].filter(Boolean).join(", "), lead };
}

/** Splits rows into Today, Yesterday and the earlier days, keeping the mailbox's order. */
export function byDay(items: ThreadSummary[]) {
  const groups: { key: string; day: Day; date: Date | null; items: ThreadSummary[] }[] = [];
  for (const item of items) {
    const value = threadTime(item), date = value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
    const day = date ? dayOf(date) : "earlier", key = day === "earlier" ? date?.toDateString() ?? "none" : day;
    const last = groups.at(-1);
    if (last?.key === key) last.items.push(item); else groups.push({ key, day, date, items: [item] });
  }
  return groups;
}

export function DayHeading({ day, date, first = false }: { day: Day; date: Date | null; /** The first heading sits close under the chips. */ first?: boolean }) {
  const t = useTranslations("OfficeMail.list"), moment = useMoment();
  if (day === "earlier" && !date) return null;
  return <h3 className={cn("px-4 pb-1 text-[13px] font-semibold text-muted-foreground", first ? "pt-0" : "pt-3")} data-testid="day-heading">{day === "earlier" ? moment(date!, shortDate(date!)) : t(day)}</h3>;
}

export function MailRow({ item, self, selected = false, onSelect }: { item: ThreadSummary; self?: string; selected?: boolean; onSelect: () => void }) {
  const t = useTranslations("OfficeMail.list"), moment = useMoment();
  const unread = Boolean(item.unread), value = threadTime(item), date = value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
  const { label, lead } = participants(item, self, t("you"));
  const count = item.messageCount ?? 1;
  return <Button type="button" variant="ghost" onClick={onSelect} aria-current={selected ? "true" : undefined} data-testid="row" data-unread={unread} data-selected={selected}
    className={cn("h-auto w-full items-start justify-start gap-3 rounded-none px-4 pt-3 pb-0 text-start font-normal whitespace-normal", selected && "bg-primary/10 hover:bg-primary/10 dark:bg-primary/25 dark:hover:bg-primary/25")}>
    <MailAvatar label={isSelf(lead, self) || lead.name === t("you") ? t("you") : displayName(lead) || label} self={isSelf(lead, self) || lead.name === t("you")} />
    <span className="block min-w-0 flex-1 border-b pb-3 [li:last-child_&]:border-0">
      <span className="flex items-baseline gap-2">
        <span className={cn("min-w-0 flex-1 truncate text-[15.5px]", unread ? "font-bold" : "font-medium")} data-testid="row-from">{unread && <span className="sr-only">{t("unread")} </span>}{label || t("unknownSender")}
          {count > 1 && <span className="ms-1.5 text-[13px] font-medium text-muted-foreground" data-testid="message-count">{count}</span>}</span>
        {date && <time dateTime={value!} className={cn("shrink-0 text-[13px] tabular-nums", unread ? "font-semibold text-primary" : "text-muted-foreground")}>{moment(date, shortDate(date))}</time>}
      </span>
      <span className={cn("block truncate text-[15px]", unread && "font-bold")} data-testid="row-subject">{item.subject || t("noSubject")}</span>
      <span className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{item.snippet ?? ""}</span>
        {item.marker.contactId && <Link2 className="size-3.5 shrink-0 text-muted-foreground" role="img" aria-label={t("linked")} data-testid="linked-marker" />}
        {item.starred && <MailStar className="size-4 shrink-0" role="img" aria-label={t("starred")} data-testid="starred-marker" />}
        {unread && <span className="size-2.5 shrink-0 rounded-full bg-primary" aria-hidden="true" data-testid="unread-dot" />}
      </span>
      {item.file && <span className="mt-1.5 flex min-w-0 items-center gap-2" data-testid="row-file">
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-[11px] border py-1 ps-1.5 pe-2.5 text-[13px] font-medium"><FileKind name={item.file.name} mimeType={item.file.mimeType} /><span className="truncate">{item.file.name}</span></span>
        {(item.fileCount ?? 1) > 1 && <span className="text-[13px] text-muted-foreground">{t("moreFiles", { count: item.fileCount! - 1 })}</span>}
      </span>}
    </span>
  </Button>;
}

/** The phone row: two calm lines, the star as its own target, attachments as small chips. */
export function PhoneMailRow({ item, self, onSelect, onStar }: { item: ThreadSummary; self?: string; onSelect: () => void; /** Where the mailbox can star. */ onStar?: () => void }) {
  const t = useTranslations("OfficeMail.list"), th = useTranslations("OfficeMail.thread"), moment = useMoment();
  const unread = Boolean(item.unread), value = threadTime(item), date = value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
  const { label, lead } = participants(item, self, t("you")), mine = isSelf(lead, self) || lead.name === t("you");
  const count = item.messageCount ?? 1, tone = unread ? "font-bold text-foreground" : "font-normal text-muted-foreground";
  return <div className="relative" data-testid="row" data-unread={unread}>
    <Button type="button" variant="ghost" onClick={onSelect} className="h-auto min-h-20 w-full items-center justify-start gap-3 rounded-none px-4 py-2.5 text-start font-normal whitespace-normal">
      <MailAvatar label={mine ? t("you") : displayName(lead) || label} self={mine} />
      <span className="block min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className={cn("truncate text-[15.5px]", tone)} data-testid="row-from">{unread && <span className="sr-only">{t("unread")} </span>}{label || t("unknownSender")}</span>
          {count > 1 && <span className="shrink-0 rounded-md border px-1.5 text-xs font-medium text-muted-foreground" data-testid="message-count">{count}</span>}
          {date && <time dateTime={value!} className={cn("ms-auto shrink-0 text-[13px] tabular-nums", unread ? "font-semibold text-foreground" : "text-muted-foreground")}>{moment(date, shortDate(date))}</time>}
        </span>
        <span className="flex items-center gap-2 pe-10">
          <span className={cn("truncate text-[15px]", tone)} data-testid="row-subject">{item.subject || t("noSubject")}</span>
          {item.marker.contactId && <Link2 className="size-3.5 shrink-0 text-muted-foreground" role="img" aria-label={t("linked")} data-testid="linked-marker" />}
        </span>
        {item.file && <span className="mt-1 flex min-w-0 items-center gap-1.5" data-testid="row-file">
          <span className="inline-flex min-w-0 items-center gap-1 rounded-full border py-0.5 ps-2 pe-2.5 text-xs font-medium"><Paperclip className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" /><span className="truncate">{item.file.name}</span></span>
          {(item.fileCount ?? 1) > 1 && <span className="shrink-0 text-xs text-muted-foreground">{t("moreFiles", { count: item.fileCount! - 1 })}</span>}
        </span>}
      </span>
    </Button>
    {/* Beside the row, not inside it: starring never opens. */}
    {onStar ? <div className="absolute end-1.5 top-8"><Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={item.starred ? th("unstar") : th("star")} aria-pressed={Boolean(item.starred)} onClick={onStar} data-testid="row-star">
      <MailStar on={Boolean(item.starred)} className={cn("size-[18px]", !item.starred && "text-muted-foreground")} data-testid={item.starred ? "starred-marker" : undefined} /></Button></div>
      : item.starred && <MailStar className="absolute end-5 top-11 size-4" role="img" aria-label={t("starred")} data-testid="starred-marker" />}
  </div>;
}
