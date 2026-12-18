/** Derived from Shadcn UI Kit item dashboard-dropdown6 (premium), registry retrieved 2026-12-17, approved 2026-12-17 (Plan and usage screens, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlanUsage } from "@/components/plan/use-plan-usage";

/**
 * The owner's profile menu: the plan and the contacts used of its limit ("Free · 34 of 100 contacts"), then the upgrade action. The action is a
 * disabled menu item marked Coming soon (billing is not open), so nothing here links to checkout. Only owners are offered this (the shell decides).
 */
export function PlanUsageMenuLine({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Plans"), format = useFormatter();
  const { state } = usePlanUsage(tenantId);
  let line: string | null = null;
  if (state.status === "ready") {
    const { plan, meters } = state.usage, contacts = meters.contacts;
    const name = t(`names.${plan}`), meter = t("meters.contacts");
    line = contacts.limit === "unlimited"
      ? t("menu.lineUnlimited", { plan: name, used: format.number(contacts.used), meter })
      : t("menu.line", { plan: name, used: format.number(contacts.used), limit: format.number(contacts.limit as number), meter });
  }
  return <>
    <div className="min-w-0 px-2 py-1.5" data-plan-usage="">
      {state.status === "loading" && <Skeleton className="h-4 w-40" />}
      {state.status === "error" && <p className="truncate text-sm text-muted-foreground">{t("menu.unavailable")}</p>}
      {line !== null && <p className="truncate text-sm tabular-nums">{line}</p>}
    </div>
    <DropdownMenuItem disabled className="min-h-11 lg:min-h-0" data-plan-upgrade="">
      {t("upgrade")}
      <Badge variant="outline" className="ms-auto">{t("comingSoon")}</Badge>
    </DropdownMenuItem>
  </>;
}
