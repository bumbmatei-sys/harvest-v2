/** Derived from Shadcn UI Kit item chat-ui4 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6). Visual reference only; local changes: docs/ui-sources.md. */
import { getFormatter, getTranslations } from "next-intl/server";
import { dayKey } from "@/lib/event-view";
import type { CaseEvent } from "@/lib/follow-up-ui";
import { serverNow } from "@/server/event-page";

/**
 * "So far": the events a case record proves (opened, last assigned, last state change), newest first. The case keeps no history and no notes, so this is
 * not a log and offers no composer; it shows only timestamps the API returned.
 */
export async function FollowUpTimeline({ events, assignee, timeZone }: { events: CaseEvent[]; assignee: string | null; timeZone: string }) {
  const t = await getTranslations("FollowUp");
  const format = await getFormatter();
  // "Today, 5:20 PM", "Yesterday, 5:20 PM", then the day: in the ministry's time zone.
  const now = serverNow(), today = dayKey(new Date(now).toISOString(), timeZone), yesterday = dayKey(new Date(now - 86_400_000).toISOString(), timeZone);
  const when = (at: Date) => {
    const day = dayKey(at.toISOString(), timeZone), time = format.dateTime(at, { hour: "numeric", minute: "2-digit", timeZone });
    return day === today ? t("todayAt", { time }) : day === yesterday ? t("yesterdayAt", { time }) : format.dateTime(at, { month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone });
  };
  return <ol aria-label={t("timelineLabel")} className="space-y-4">
    {[...events].reverse().map((event) => <li key={`${event.kind}-${event.at.toISOString()}`} className="flex gap-3">
      <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
      <div className="min-w-0"><p className="text-sm font-medium">{event.kind === "state" && event.state ? t(`so.${event.state}`) : t(`events.${event.kind === "assigned" ? "assigned" : "opened"}`, { name: assignee ?? "" })}</p>
        <time dateTime={event.at.toISOString()} className="text-xs text-muted-foreground">{when(event.at)}</time></div>
    </li>)}
  </ol>;
}
