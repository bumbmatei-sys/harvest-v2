/** Derived from Shadcn UI Kit item social-media-post2 (premium), registry retrieved 2026-12-03, approved 2026-11-27, again 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";

import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";

/** "Today · 6:56 PM", "Yesterday · 7:54 PM", "Tomorrow · …" or "Nov 27 · 6:30 PM", in the post's time zone (the prototype's card date line). */
export function cardWhen(iso: string, timeZone: string, locale: string, labels: { today: string; yesterday: string; tomorrow: string }) {
  const date = new Date(iso), day = (value: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
  const offset = (days: number) => day(new Date(Date.now() + days * 86_400_000));
  const relative = day(date) === offset(0) ? labels.today : day(date) === offset(-1) ? labels.yesterday : day(date) === offset(1) ? labels.tomorrow : null;
  const time = new Intl.DateTimeFormat(locale, { timeZone, hour: "numeric", minute: "2-digit" }).format(date);
  return `${relative ?? new Intl.DateTimeFormat(locale, { timeZone, month: "short", day: "numeric" }).format(date)} · ${time}`;
}

/**
 * One post card on phones, as the founder's prototype (`draftCard`: drafts, scheduled and sent posts): the date line with the status tag, the text,
 * and the platform marks. The whole card opens the post (the composer for a draft, the post dialog for a queued or sent post); `footer` is a
 * notice row under the card (per-destination states).
 */
export function PhonePostCard({ when, badge, text, glyphs, href, onOpen, openLabel, footer, testId, kind }: {
  when: string; badge: React.ReactNode; text: string; glyphs: React.ReactNode; href?: string; onOpen?: () => void; openLabel: string;
  footer?: React.ReactNode; testId: string; kind: string;
}) {
  const body = <>
    <CardHeader className="flex flex-row items-center justify-between gap-3 px-3.5">
      <p className="text-muted-foreground min-w-0 truncate text-[13px] tabular-nums">{when}</p>
      <div className="flex shrink-0 items-center">{badge}</div>
    </CardHeader>
    <CardContent className="px-3.5">
      <p className="line-clamp-3 text-[15px] leading-relaxed break-words">{text}</p>
    </CardContent>
    <CardFooter className="px-3.5">
      <div className="text-muted-foreground flex min-h-4 items-center gap-2.5">{glyphs}</div>
    </CardFooter>
  </>;
  const area = "flex w-full flex-col gap-3 rounded-2xl py-3.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
  return (
    <Card className="relative w-full gap-0 overflow-hidden rounded-2xl py-0 shadow-none" data-testid={testId} data-queue-kind={kind}>
      {href
        ? <Link href={href} prefetch={false} aria-label={openLabel} className={area} data-testid="post-card-open">{body}</Link>
        : <button type="button" onClick={onOpen} aria-label={openLabel} className={area} data-testid="post-card-open">{body}</button>}
      {footer && <div className="border-t px-3.5 py-3">{footer}</div>}
    </Card>
  );
}
