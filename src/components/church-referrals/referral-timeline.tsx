/** Derived from Shadcn UI Kit item chat-ui4 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6), reuse approved 2026-12-10 (HC-18 referral screens; no new kit item), as follow-up-timeline.tsx. Visual reference only; local changes: docs/ui-sources.md. */
import { getFormatter, getTranslations } from "next-intl/server";
import { CircleCheck, CircleX, Hourglass, Send } from "lucide-react";
import type { ReferralStatus } from "@/lib/church-referral-ui";

const icons = { sent: Send, accepted: CircleCheck, declined: CircleX, until: Hourglass } as const;

/**
 * What the referral record proves, oldest first, on a rail like a thread: sent, the decision when there is one, and the read deadline after which it is
 * erased. The referral keeps no messages or notes beyond its timestamps, so there is no composer.
 */
export async function ReferralTimeline({ referral }: { referral: Pick<ReferralStatus, "state" | "sentAt" | "decidedAt" | "acceptedAt" | "expiresAt"> }) {
  const t = await getTranslations("ChurchReferrals.history");
  const format = await getFormatter();
  const events: { kind: keyof typeof icons; at: string }[] = [
    { kind: "sent", at: referral.sentAt },
    ...(referral.acceptedAt ? [{ kind: "accepted" as const, at: referral.acceptedAt }] : referral.state === "declined" && referral.decidedAt ? [{ kind: "declined" as const, at: referral.decidedAt }] : []),
    { kind: "until", at: referral.expiresAt },
  ];
  return <ol aria-label={t("label")} className="space-y-5" data-referral-history="">
    {events.map((event) => {
      const Icon = icons[event.kind];
      return <li key={event.kind} className="relative flex gap-3 ps-0">
        <span aria-hidden="true" className="relative z-10 mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground"><Icon className="size-3.5" /></span>
        <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p className="min-w-0 text-sm font-medium">{t(event.kind)}</p>
          <time dateTime={event.at} className="text-xs text-muted-foreground">{format.dateTime(new Date(event.at), "dateTime")}</time>
        </div>
      </li>;
    })}
  </ol>;
}
