/** Derived from Shadcn UI Kit item toggle6 (free), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { RingMark } from "@/components/social/platform-ring";
import type { ConnectionView } from "@/lib/social/api";
import type { CharacterCount } from "@/lib/social/characters";
import { platformLabels } from "@/lib/social/labels";
import { cn } from "@/lib/utils";

/**
 * The account circles at the top of the phone's post card, as drawn (docs/design/reference/social): the first is the shared post (the ministry), then one
 * per chosen account with its network's mark and a blue dot when it has its own text, then "+" to choose accounts. One row, scrolling sideways.
 */
export function PhoneChips({ author, connections, value, onValueChange, ownText, reasonFor, countFor, onAdd, addLabel }: {
  author: string; connections: readonly ConnectionView[]; value: string; onValueChange: (value: string) => void;
  ownText: (connection: ConnectionView) => boolean; reasonFor: (connection: ConnectionView) => string | undefined; countFor: (connection: ConnectionView) => CharacterCount;
  onAdd: () => void; addLabel: string;
}) {
  const t = useTranslations("SocialPublish.phone");
  const initials = author.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => Array.from(word)[0]?.toUpperCase()).join("");
  const circle = "relative inline-flex size-12 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:ring-2 aria-checked:ring-primary";
  return <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]" data-testid="phone-chips">
    <div role="radiogroup" aria-label={t("tabs")} className="flex shrink-0 items-center gap-2">
      <button type="button" role="radio" aria-checked={value === "shared"} aria-label={t("shared")} data-testid="phone-chip" data-chip="shared" className={circle} onClick={() => onValueChange("shared")}>
        <span aria-hidden="true" className="inline-flex size-10 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{initials}</span>
      </button>
      {connections.map((connection) => {
        const label = platformLabels[connection.platform], own = ownText(connection), reason = reasonFor(connection);
        return <button key={connection.id} type="button" role="radio" aria-checked={value === connection.id} data-testid="phone-chip" data-chip={connection.platform} data-own={own || undefined}
          aria-label={[label, own ? t("ownTextDot") : "", reason ?? ""].filter(Boolean).join(", ")} className={cn(circle, reason && "opacity-60")} onClick={() => onValueChange(connection.id)}>
          <RingMark platform={connection.platform} count={countFor(connection)} name={connection.displayName ?? label} size={44} />
          {own && <span aria-hidden="true" className="absolute top-0 right-0 size-3 rounded-full border-2 border-card bg-primary" data-testid="own-text-dot" />}
        </button>;
      })}
    </div>
    <button type="button" data-testid="phone-author" aria-label={addLabel} onClick={onAdd}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-secondary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Plus aria-hidden="true" className="size-5" /></button>
  </div>;
}
