/** Harvest-owned, no kit code: it places indicator1's dot (src/components/ui/indicator.tsx, approved 2026-12-03) beside one line. Notes: docs/ui-sources.md, Harvest Mobile M20. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { Indicator, IndicatorBadge } from "@/components/ui/indicator";

type Presence = { count: number | null; few: boolean };
/** How often an open community page says "still here": inside the server's 90-second presence window. */
const beat = 60_000;

/**
 * The members viewing this community now, from the presence route: the page sends a heartbeat when it opens and every minute while it is visible,
 * and each answer carries the count (exact from 5; below that only "a few", so a small group cannot be counted). Null until the first answer.
 */
export function useCommunityPresence(slug: string, on: boolean) {
  const [presence, setPresence] = useState<Presence | null>(null);
  useEffect(() => {
    if (!on) return;
    let stopped = false, timer: ReturnType<typeof setTimeout> | undefined;
    const send = async () => {
      if (document.visibilityState === "visible") {
        const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/presence`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store" }).catch(() => null);
        if (response?.ok && !stopped) setPresence(await response.json() as Presence);
      }
      if (!stopped) timer = setTimeout(() => void send(), beat);
    };
    const wake = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void send(); } };
    void send();
    document.addEventListener("visibilitychange", wake);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener("visibilitychange", wake); };
  }, [slug, on]);
  return presence;
}

/** "N here now" with indicator1's green dot (Eden 21 and the prototype's community header); nothing while nobody else is counted. */
export function HereNow({ presence, className }: { presence: Presence | null; className?: string }) {
  const t = useTranslations("CommunityExtras");
  if (!presence || (!presence.few && !presence.count)) return null;
  return <p className={className} data-community-here="">
    <span className="inline-flex items-center gap-2">
      <Indicator className="inline-flex size-2"><span aria-hidden="true" className="size-2" /><IndicatorBadge dot tone="success" size="sm" position="top-left" aria-hidden="true" className="translate-x-0 translate-y-0" /></Indicator>
      {presence.few ? t("hereFew") : t("hereNow", { count: presence.count ?? 0 })}
    </span>
  </p>;
}
