/** Derived from Shadcn UI Kit item switch-card1 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6); used again for the C19 member leaderboard opt-out, approved 2026-12-05. Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Eye } from "lucide-react";
import { eventCard } from "@/components/events/visitor-event";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { cn } from "@/lib/utils";
import type { PointsTarget } from "@/components/communities/points-host-dialogs";

export type LeaderboardVisibility = { hidden: boolean; hiddenBy: "self" | "host" | null };

/**
 * The member's own "Show me on the leaderboard" switch (founder decision 5 Dec 2026, PRD §6.6). The change shows at once and rolls back on an error;
 * while a host has hidden the member the switch is off and disabled with one line, which is also what a 409 `leaderboard_host_hidden` shows.
 * The page refreshes after a change so the leaderboard drops or restores the row.
 */
export function LeaderboardVisibilitySwitch({ target, visibility, drawn = false }: { target: PointsTarget; visibility: LeaderboardVisibility; /** The phone card under the list, with its own tile and words. */ drawn?: boolean }) {
  const t = useTranslations("CommunityPoints.visibility"), request = useRequest(), router = useRouter(), id = useId();
  const [shown, setShown] = useState(!visibility.hidden), [host, setHost] = useState(visibility.hiddenBy === "host");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function change(next: boolean) {
    const before = shown;
    setShown(next); setBusy(true); setError("");
    const result = await request(`/api/workspaces/${target.tenantId}/communities/${target.communityId}/points`,
      { method: "POST", body: { action: "set_my_leaderboard_visibility", input: { hidden: !next } } });
    setBusy(false);
    if (!result.ok) {
      setShown(before);
      if (result.status === 409 && result.details?.code === "leaderboard_host_hidden") { setHost(true); setShown(false); }
      else setError(result.error);
      return;
    }
    router.refresh();
  }
  return <div data-testid="leaderboard-visibility" className={drawn ? eventCard : "rounded-lg border"}>
    <div className={cn("flex items-center gap-3 px-3", drawn ? "py-2.5" : "py-1.5")}>
      {drawn && <AppTile app={{ icon: Eye, tone: "blue" }} className="size-10" />}
      <Label htmlFor={id} className={cn("flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center gap-0.5", !host && "cursor-pointer")}>
        <span className={cn("text-sm font-medium", host && "text-muted-foreground")}>{t(drawn ? "listLabel" : "label")}</span>
        {(host || drawn) && <span className="text-muted-foreground text-xs font-normal">{t(host ? "hostHidden" : "membersOnly")}</span>}
      </Label>
      <Switch id={id} checked={!host && shown} disabled={host || busy} onCheckedChange={change} />
    </div>
    {error && <p role="alert" className="text-destructive border-t px-3 py-2 text-xs">{error}</p>}
  </div>;
}
