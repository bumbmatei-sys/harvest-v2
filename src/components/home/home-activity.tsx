/** Derived from Shadcn UI Kit item timeline-block3 (premium), registry retrieved 2026-12-04, approved 2026-12-04 (Harvest Mobile M3b). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  FileText,
  HeartHandshake,
  ListChecks,
  Mail,
  Newspaper,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { dayKey } from "@/lib/event-view";
import { formatMinor } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import type { ActivityKind, ActivityPage, ActivityRow } from "@/server/home-activity";

const icons: Record<ActivityKind, LucideIcon> = {
  member_joined: UsersRound,
  newsletter_sent: Mail,
  gift_recorded: HeartHandshake,
  doc_updated: FileText,
  article_updated: Newspaper,
  task_completed: ListChecks,
};

/**
 * The ministry activity feed on phones (Home › Overview › Activity). The kit's grouped timeline (a section per day, an icon by each row, a
 * button that loads older activity) laid out as the prototype's rows (`activity()` in harvest-mobile core.js): a rounded icon tile, the day,
 * the title and one muted line, divided rows. Each row opens the record. "See more" reads the next page with the feed's cursor.
 */
export function HomeActivity({ tenantId, initial }: { tenantId: string; initial: ActivityPage }) {
  const t = useTranslations("MinistryHome.activity");
  const format = useFormatter(), locale = useLocale();
  const request = useRequest();
  const [rows, setRows] = useState(initial.rows);
  const [next, setNext] = useState(initial.next);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");

  async function more() {
    if (!next) return;
    setBusy(true); setError("");
    const result = await request<ActivityPage>(`/api/workspaces/${tenantId}/home/activity?cursor=${encodeURIComponent(next)}`, { method: "GET" });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setRows((current) => [...current, ...result.data.rows]);
    setNext(result.data.next);
  }

  const { today, yesterday } = initial;
  const dayLabel = (key: string, at: string) => key === today ? t("today") : key === yesterday ? t("yesterday")
    : format.dateTime(new Date(at), { month: "short", day: "numeric", ...(key.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone: initial.timeZone });
  const groups: { key: string; label: string; items: ActivityRow[] }[] = [];
  for (const row of rows) {
    const key = dayKey(row.at, initial.timeZone);
    const group = groups.at(-1);
    if (group?.key === key) group.items.push(row);
    else groups.push({ key, label: dayLabel(key, row.at), items: [row] });
  }
  const line = (row: ActivityRow) => {
    const subject = row.subject.trim() || t("untitled");
    if (row.kind === "member_joined") return row.person ? t("joinedNamed", { person: row.person, community: subject }) : t("joined", { community: subject });
    if (row.kind === "gift_recorded" && row.amount) {
      return t("gift", { amount: formatMinor(Number(row.amount.cents), row.amount.currency, locale), fund: subject });
    }
    return subject;
  };

  return (
    <div data-home-activity className="flex flex-col">
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`activity-${group.key}`} className="flex flex-col">
          <h2 id={`activity-${group.key}`} className="sr-only">{group.label}</h2>
          <ol className="divide-y border-b">
            {group.items.map((row) => {
              const Icon = icons[row.kind];
              return (
                <li key={row.key}>
                  <Link
                    href={row.href}
                    className="hover:bg-muted/50 flex items-start gap-[13px] py-[17px] outline-none transition-colors focus-visible:bg-muted/50"
                  >
                    <span className="bg-muted text-accent-sage flex h-[41px] w-[39px] shrink-0 items-center justify-center rounded-xl">
                      <Icon aria-hidden="true" className="size-[19px]" />
                    </span>
                    <div className="flex min-w-0 flex-col">
                      <span className="text-muted-foreground text-[11px]">{group.label}</span>
                      <p className="text-[15px] font-semibold leading-snug">{t(`kinds.${row.kind}`)}</p>
                      <p className="text-muted-foreground mt-1 text-sm break-words">{line(row)}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {error && <p role="alert" className="text-destructive pt-3 text-sm">{error}</p>}
      {next && (
        <Button variant="outline" className="mt-4 min-h-11 w-full" disabled={busy} onClick={() => void more()}>
          {busy && <Spinner size="sm" decorative />}
          {t("seeMore")}
        </Button>
      )}
    </div>
  );
}
