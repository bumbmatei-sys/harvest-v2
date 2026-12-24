/** Derived from Shadcn UI Kit item chat-ui4 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6). Visual reference only; local changes: docs/ui-sources.md. */
import { getFormatter, getTranslations } from "next-intl/server";
import type { CaseEvent } from "@/lib/follow-up-ui";

/**
 * "So far": the events a case record proves (opened, last assigned, last state change), newest first. The case keeps no history and no notes, so this is
 * not a log and offers no composer; it shows only timestamps the API returned.
 */
export async function FollowUpTimeline({ events, assignee }: { events: CaseEvent[]; assignee: string | null }) {
  const t = await getTranslations("FollowUp");
  const format = await getFormatter();
  return <ol aria-label={t("timelineLabel")} className="space-y-4">
    {[...events].reverse().map((event) => <li key={`${event.kind}-${event.at.toISOString()}`} className="flex gap-3">
      <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
      <div className="min-w-0"><p className="text-sm font-medium">{event.kind === "state" && event.state ? t(`so.${event.state}`) : t(`events.${event.kind === "assigned" ? "assigned" : "opened"}`, { name: assignee ?? "" })}</p>
        <time dateTime={event.at.toISOString()} className="text-xs text-muted-foreground">{format.dateTime(event.at, "dateTime")}</time></div>
    </li>)}
  </ol>;
}
