/** Derived from Shadcn UI Kit item toggle6 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Indicator, IndicatorBadge } from "@/components/ui/indicator";
import { ConnectCircle } from "@/components/social/platform-ring";
import { PlatformLogo } from "@/components/social/platform-logo";
import type { ConnectionView } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";
import { cn } from "@/lib/utils";

/**
 * The phone composer's tab row (Eden 05 to 10, 14): "Shared" first, then one chip per selected account with a radio circle (filled on the open tab),
 * the platform glyph and a dot when that platform has its own text, then "+" to connect another account. One row, scrolling sideways.
 */
export function PhoneChips({ tenantId, connections, value, onValueChange, ownText, reasonFor }: {
  tenantId: string; connections: readonly ConnectionView[]; value: string; onValueChange: (value: string) => void;
  ownText: (connection: ConnectionView) => boolean; reasonFor: (connection: ConnectionView) => string | undefined;
}) {
  const t = useTranslations("SocialPublish.phone"), composer = useTranslations("SocialPublish.composer");
  const circle = (on: boolean) => <span aria-hidden="true" className={cn("size-4 shrink-0 rounded-full border-2", on ? "border-foreground bg-foreground ring-2 ring-inset ring-background" : "border-muted-foreground/60")} />;
  return <div className="-mx-4 flex items-center gap-[7px] overflow-x-auto px-4 pb-1 [scrollbar-width:none]" data-testid="phone-chips">
    <ToggleGroup type="single" spacing={1.75} value={value} onValueChange={(next) => { if (next) onValueChange(next); }} aria-label={t("tabs")} className="shrink-0">
      <ToggleGroupItem value="shared" variant="outline" data-testid="phone-chip" data-chip="shared" className="rounded-full px-4 data-[state=on]:bg-muted">
        {t("shared")}
      </ToggleGroupItem>
      {connections.map((connection) => {
        const label = platformLabels[connection.platform], own = ownText(connection), reason = reasonFor(connection);
        return <ToggleGroupItem key={connection.id} value={connection.id} variant="outline" data-testid="phone-chip" data-chip={connection.platform} data-own={own || undefined}
          aria-label={[label, own ? t("ownTextDot") : "", reason ?? ""].filter(Boolean).join(", ")}
          className={cn("gap-2 rounded-full px-3 data-[state=on]:bg-muted", reason && "text-muted-foreground")}>
          {circle(value === connection.id)}
          <PlatformLogo platform={connection.platform} className="size-4" />
          {own && <Indicator className="h-4 w-2 items-center" data-testid="own-text-dot"><IndicatorBadge dot tone="secondary" size="sm" className="static translate-x-0 translate-y-0" /></Indicator>}
          {reason && <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />}
        </ToggleGroupItem>;
      })}
    </ToggleGroup>
    <ConnectCircle href={`/workspaces/${tenantId}/social/accounts`} label={composer("connectAnother")} />
  </div>;
}
