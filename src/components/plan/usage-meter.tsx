/** Derived from Shadcn UI Kit item kpi-card2 (premium), registry retrieved 2026-12-17, approved 2026-12-17 (Plan and usage screens, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { useAmount } from "@/components/plan/use-allowance";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { isNotIncluded, percentUsed, type MeterUsageView } from "@/lib/plan-usage";
import type { MeterState } from "@/lib/plan-catalog";

const ticks = 48;

// Primary below 80%, amber from 80%, red from 95% and when full (the kit's tick meter with the plan's warning thresholds).
function tickClass(state: MeterState) {
  if (state === "warn80") return "bg-warning";
  if (state === "warn95" || state === "full") return "bg-destructive";
  return "bg-primary";
}

/** One meter as a card: the used count of its limit, a tick bar, and the state in words once it is getting full. Unlimited shows the count. */
export function UsageMeter({ usage }: { usage: MeterUsageView }) {
  const t = useTranslations("Plans"), amountOf = useAmount();
  const name = t(`meters.${usage.meter}`);
  const amount = (value: number) => amountOf(usage.meter, value);
  const used = amount(usage.used);
  const unlimited = usage.limit === "unlimited", notIncluded = isNotIncluded(usage);
  const percent = unlimited || notIncluded ? 0 : percentUsed(usage.used, usage.limit as number);
  const filled = Math.round((percent / 100) * ticks);
  const headline = typeof usage.limit === "number" && !notIncluded ? t("usedOf", { used, limit: amount(usage.limit) }) : used;
  return <Card className="gap-3 py-4" data-plan-meter={usage.meter}>
    <CardContent className="space-y-3 px-4">
      <h3 className="text-muted-foreground text-sm font-medium capitalize">{name}</h3>
      {notIncluded ? <p className="text-muted-foreground text-sm">{t("notIncluded")}</p> : <>
        <div className="flex flex-col">
          <p className="text-xl font-semibold tracking-tight tabular-nums">{unlimited ? used : headline}</p>
          {unlimited && <p className="text-muted-foreground text-xs">{t("unlimited")}</p>}
        </div>
        {!unlimited && <div className="space-y-2">
          <div className="flex h-2.5 items-end gap-0.5" role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={headline}>
            {Array.from({ length: ticks }, (_, index) => <span key={index} className={cn("flex-1 rounded-full", index < filled ? cn("h-full", tickClass(usage.state)) : "bg-border h-1")} />)}
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className={cn(usage.state === "warn80" && "text-warning", (usage.state === "warn95" || usage.state === "full") && "text-destructive")}>
              {usage.state === "ok" ? null : t(`state.${usage.state}`)}
            </span>
            <span className="text-muted-foreground tabular-nums">{t("percent", { value: percent })}</span>
          </div>
        </div>}
      </>}
    </CardContent>
  </Card>;
}
