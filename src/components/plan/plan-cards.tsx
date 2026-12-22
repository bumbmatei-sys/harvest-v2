/** Derived from Shadcn UI Kit item pricing15 (premium), registry retrieved 2026-12-17, approved 2026-12-17 (Plan and usage screens, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAllowance } from "@/components/plan/use-allowance";
import { planCatalog, planIds, type PlanId } from "@/lib/plan-catalog";
import { usageMeters } from "@/lib/plan-usage";
import { cn } from "@/lib/utils";

export type Billing = "monthly" | "yearly";

/**
 * The billing period tabs around the plan content. They change the wording only: no price is set or shown until billing opens. The content sits in
 * the active tab's panel, so each tab's controls point at a panel that exists.
 */
export function BillingTabs({ value, onChange, children }: { value: Billing; onChange: (value: Billing) => void; children: React.ReactNode }) {
  const t = useTranslations("Plans");
  return <Tabs value={value} onValueChange={(next) => onChange(next === "yearly" ? "yearly" : "monthly")} className="gap-4">
    <TabsList compact className="h-11 md:h-9">
      <TabsTrigger value="monthly" className="px-4">{t("tabs.monthly")}</TabsTrigger>
      <TabsTrigger value="yearly" className="px-4">{t("tabs.yearly")}</TabsTrigger>
    </TabsList>
    <TabsContent value={value} className="mt-0">{children}</TabsContent>
  </Tabs>;
}

/** The four plans (Free, Starter, Pro, Organization) with every limit from the catalog. The current plan is marked; the others show Coming soon. */
export function PlanCards({ current, billing }: { current: PlanId; billing: Billing }) {
  const t = useTranslations("Plans"), allowance = useAllowance();
  return <div className="grid gap-4 sm:grid-cols-2">
    {planIds.map((id) => {
      const plan = planCatalog[id], isCurrent = id === current;
      return <Card key={id} data-plan-card={id} className={cn("h-full gap-4 py-5", isCurrent && "ring-1 ring-primary")}>
        <CardHeader className="gap-1 px-5">
          <CardTitle className="flex items-center justify-between gap-2 text-lg">
            {t(`names.${id}`)}
            {isCurrent && <Badge variant="secondary">{t("current")}</Badge>}
          </CardTitle>
          <p className="text-sm text-muted-foreground">{id === "free" ? t("freeForever") : t(`billing.${billing}`)}</p>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-4 px-5">
          {!isCurrent && <Button className="min-h-11 w-full md:min-h-9" disabled>{t("comingSoon")}</Button>}
          <Separator />
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
            {usageMeters.map((meter) => <li key={meter} className="flex items-center justify-between gap-3">
              <span className="min-w-0 capitalize">{t(`meters.${meter}`)}</span>
              <span className="shrink-0 text-right tabular-nums">{allowance(meter, plan.limits[meter])}</span>
            </li>)}
          </ul>
        </CardContent>
      </Card>;
    })}
  </div>;
}
