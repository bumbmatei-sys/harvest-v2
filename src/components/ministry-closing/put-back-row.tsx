/** Reuse only: a SettingsList row with the shared AppTile. The lasting way back to the events closing cancelled. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { SettingsListRow } from "@/components/settings/settings-list";
import { ministryHomePath } from "@/lib/ministry-landing";

/** "Cancelled events" for the owner, for as long as one can still be put back: it opens the Welcome back window again. */
export function usePutBackRow(tenantId: string | null | undefined): SettingsListRow[] {
  const t = useTranslations("MinistryClosing");
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!tenantId) return;
    let live = true;
    void fetch(`/api/workspaces/${tenantId}/closing`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<{ events: unknown[] }> : null).catch(() => null)
      .then((body) => { if (live) setCount(body?.events.length ?? 0); });
    return () => { live = false; };
  }, [tenantId]);
  return tenantId && count > 0 ? [{ id: "cancelled-events", kind: "link", icon: CalendarDays, leading: <AppTile app={{ icon: CalendarDays, tone: "teal" }} />, label: t("cancelledEvents"), detail: t("putBackLeft", { count }), href: `${ministryHomePath(tenantId)}?kept=1` }] : [];
}
