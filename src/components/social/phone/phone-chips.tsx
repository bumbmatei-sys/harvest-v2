/** Derived from Shadcn UI Kit item toggle6 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
  return <div className="-mx-4 flex items-center gap-[7px] overflow-x-auto px-4 pb-1 [scrollbar-width:none]" data-testid="phone-chips">
    <ToggleGroup type="single" spacing={1.75} value={value} onValueChange={(next) => { if (next) onValueChange(next); }} aria-label={t("tabs")} className="shrink-0">
      <ToggleGroupItem value="shared" variant="outline" data-testid="phone-chip" data-chip="shared" className="px-4">
        {t("shared")}
      </ToggleGroupItem>
      {connections.map((connection) => {
        const label = platformLabels[connection.platform], own = ownText(connection), reason = reasonFor(connection);
        return <ToggleGroupItem key={connection.id} value={connection.id} variant="outline" data-testid="phone-chip" data-chip={connection.platform} data-own={own || undefined}
          aria-label={[label, own ? t("ownTextDot") : "", reason ?? ""].filter(Boolean).join(", ")}
          className={cn("gap-2 px-3 data-[state=on]:before:bg-muted", reason && "text-muted-foreground")}>
          <PlatformLogo colored platform={connection.platform} className="size-4" />
          {own && <span aria-hidden="true" className="size-2 rounded-full bg-primary" data-testid="own-text-dot" />}
          {reason && <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />}
        </ToggleGroupItem>;
      })}
    </ToggleGroup>
    <ConnectCircle href={`/workspaces/${tenantId}/social/accounts`} label={composer("connectAnother")} />
  </div>;
}
