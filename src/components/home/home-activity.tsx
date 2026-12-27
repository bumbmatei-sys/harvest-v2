/** Derived from Shadcn UI Kit item timeline-block3 (premium), registry retrieved 2026-12-04, approved 2026-12-04 (Harvest Mobile M3b). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";

import { AppTile } from "@/components/phone-nav/app-dock";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { dayKey } from "@/lib/event-view";
import { formatMinor } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import type { ActivityKind, ActivityPage, ActivityRow } from "@/server/home-activity";
import { useServerRows } from "@/hooks/use-server-rows";

/** Each kind sits in its own app's coloured tile. */
const apps: Record<ActivityKind, string> = { member_joined: "communities", newsletter_sent: "newsletter", gift_recorded: "giving", doc_updated: "docs", article_updated: "website", task_completed: "tasks" };

/**
 * The ministry activity feed on phones (Home › Overview › Activity). The kit's grouped timeline (a section per day, each kind's app tile by each row, a
 * button that loads older activity): the day once as a heading, then the title and one muted line, rows divided by a hairline. Each row opens the record. "See more" reads the next page with the feed's cursor.
 */
export function HomeActivity({ tenantId, initial }: { tenantId: string; initial: ActivityPage }) {
  const t = useTranslations("MinistryHome.activity");
  const format = useFormatter(), locale = useLocale();
  const request = useRequest();
  const [page, setPage] = useServerRows(initial);
  const { rows, next } = page;
  const [busy, setBusy] = useState(false), [error, setError] = useState("");

  async function more() {
    if (!next) return;
    setBusy(true); setError("");
    const result = await request<ActivityPage>(`/api/workspaces/${tenantId}/home/activity?cursor=${encodeURIComponent(next)}`, { method: "GET" });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setPage((current) => current === page
      ? { ...current, rows: [...current.rows, ...result.data.rows], next: result.data.next }
      : current);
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
          {/* The day once, over its rows; soft rows, no box. */}
          <h2 id={`activity-${group.key}`} className="mt-[18px] mb-1 text-base font-bold tracking-[-0.4px]">{group.label}</h2>
          <ol className="divide-y divide-[var(--hv-row-line)]">
            {group.items.map((row) => {
              return (
                <li key={row.key}>
                  <Link
                    href={row.href}
                    className="hover:bg-muted/50 flex min-h-14 items-center gap-[11px] rounded-lg py-[13px] outline-none transition-colors focus-visible:bg-muted/50"
                  >
                    <AppTile app={phoneAppPresentation(apps[row.kind])} className="size-9 rounded-xl [&>svg]:size-[19px]" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <p className="text-[15px] font-semibold leading-snug [[data-unified-phone]_&]:max-lg:text-sm [[data-unified-phone]_&]:max-lg:font-[550] [[data-unified-phone]_&]:max-lg:leading-[1.35]">{t(`kinds.${row.kind}`)}</p>
                      <p className="text-muted-foreground mt-1 text-sm break-words [[data-unified-phone]_&]:max-lg:mt-[3px] [[data-unified-phone]_&]:max-lg:text-xs">{line(row)}</p>
                    </div>
                    <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0 rtl:rotate-180" />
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
