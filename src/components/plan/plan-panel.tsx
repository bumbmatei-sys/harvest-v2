"use client";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronLeft, Contact, CalendarDays, FileText, FolderKanban, GraduationCap, HandHeart, HardDrive, Layers, ListChecks, Mail, MessagesSquare, Package, QrCode, Share2, Users, UsersRound, Workflow, type LucideIcon } from "lucide-react";
import { BillingTabs, PlanCards, type Billing } from "@/components/plan/plan-cards";
import { UsageMeter } from "@/components/plan/usage-meter";
import { usePlanUsage } from "@/components/plan/use-plan-usage";
import { useAllowance, useAmount } from "@/components/plan/use-allowance";
import { FieldCard } from "@/components/settings/field-card";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { planCatalog, planIds, type MeterId, type PlanId } from "@/lib/plan-catalog";
import { isNotIncluded, percentUsed, usageMeters, type MeterUsageView, type PlanUsageView } from "@/lib/plan-usage";
import { phoneSettingsQuery } from "@/lib/settings-sections";

const meterIcons: Record<MeterId, LucideIcon> = {
  seats: Users, contacts: Contact, activeProjects: FolderKanban, tasks: ListChecks, communities: MessagesSquare, communityMembers: UsersRound,
  courses: GraduationCap, digitalProducts: Package, activeEvents: CalendarDays, activeForms: FileText, qrCodes: QrCode, activeFundraisers: HandHeart,
  storageBytes: HardDrive, socialAccounts: Share2, newsletterSends: Mail, automations: Workflow,
};
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Settings > Plan and usage (owners only): the current plan, every meter's usage, then the plans. Desktop shows usage cards and plan cards;
 * on phones the same content is full-screen rows, and each plan opens its own view. Nothing here buys or changes a plan (billing is not open).
 */
export function PlanPanel({ tenantId }: { tenantId: string }) {
  const t = useTranslations("Plans");
  const phone = useMediaQuery(phoneSettingsQuery);
  const { state, retry } = usePlanUsage(tenantId);
  if (state.status === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={retry}>{t("retry")}</Button></AlertDescription></Alert>;
  if (state.status === "loading") return <div className="max-w-2xl space-y-4" aria-busy="true" data-plan-loading=""><Skeleton className="h-16 w-full" /><Skeleton className="h-32 w-full" /></div>;
  const { usage } = state;
  return <div className="max-w-3xl space-y-6" data-plan-panel="">
    {!phone && <Card className="gap-1 py-4" data-plan-current="">
      <CardContent className="flex flex-col gap-1 px-4">
        <p className="text-xs text-muted-foreground">{t("sections.currentPlan")}</p>
        <p className="text-lg font-semibold">{t(`names.${usage.plan}`)}</p>
        {usage.plan === "free" && <p className="text-sm text-muted-foreground">{t("freeForever")}</p>}
      </CardContent>
    </Card>}
    {usage.override && <p className="text-sm text-muted-foreground">{t("staffOverride")}</p>}
    {phone ? <PhonePlans usage={usage} /> : <DesktopPlans usage={usage} />}
  </div>;
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  const id = useId();
  return <section aria-labelledby={id} className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 id={id} className="text-sm font-medium">{title}</h3>{action}
    </div>
    {children}
  </section>;
}

function DesktopPlans({ usage }: { usage: PlanUsageView }) {
  const t = useTranslations("Plans");
  const [billing, setBilling] = useState<Billing>("monthly");
  return <div className="space-y-8">
    <Section title={t("sections.usage")}>
      <div className="grid gap-3 sm:grid-cols-2">{usageMeters.map((meter) => <UsageMeter key={meter} usage={usage.meters[meter]} />)}</div>
    </Section>
    <Section title={t("sections.plans")}>
      <BillingTabs value={billing} onChange={setBilling}>
        <PlanCards current={usage.plan} billing={billing} />
      </BillingTabs>
    </Section>
  </div>;
}

/** The usage of one meter as a phone row's value: "34 of 100", with its state in words once it is getting full. */
function usageValue(meter: MeterUsageView, t: ReturnType<typeof useTranslations>, amount: ReturnType<typeof useAmount>) {
  if (isNotIncluded(meter)) return t("notIncluded");
  const used = amount(meter.meter, meter.used);
  const value = meter.limit === "unlimited" ? t("pair", { first: used, second: t("unlimited") }) : t("usedOf", { used, limit: amount(meter.meter, meter.limit) });
  return meter.state === "ok" ? value : t("pair", { first: value, second: t(`state.${meter.state}`) });
}

function PhonePlans({ usage }: { usage: PlanUsageView }) {
  const t = useTranslations("Plans"), amount = useAmount();
  const [open, setOpen] = useState<PlanId | null>(null);
  if (open) return <PhonePlanView planId={open} usage={usage} onBack={() => setOpen(null)} />;
  const planRows: SettingsListRow[] = planIds.map((id) => ({
    id, kind: "open", icon: Layers, label: t(`names.${id}`), value: id === usage.plan ? t("current") : t("comingSoon"), onSelect: () => setOpen(id),
  }));
  return <div data-plan-phone="">
    <FieldCard title={t("sections.currentPlan")}>
      <div className="flex items-center justify-between gap-3 px-[15px] py-3.5" data-plan-current="">
        <div className="min-w-0"><p className="text-[17px] font-semibold tracking-tight">{t(`names.${usage.plan}`)}</p>
          {usage.plan === "free" && <p className="mt-1.5"><span className="text-[28px] font-semibold tracking-tight">{t("freePrice")}</span><span className="ms-1 text-[13px] text-[var(--st-muted)]">{t("perMonth")}</span></p>}
          {usage.plan === "free" && <p className="mt-1 text-sm text-[var(--st-muted)]">{t("freeForever")}</p>}</div>
        <Badge variant="secondary" className="shrink-0 self-start rounded-md border-0 bg-[color-mix(in_srgb,var(--st-green)_9%,transparent)] px-2 py-1 text-xs font-medium text-[color-mix(in_srgb,var(--st-green)_70%,var(--st-text))]">{t("current")}</Badge>
      </div>
    </FieldCard>
    <FieldCard title={t("sections.usage")}>
      {usageMeters.map((meter) => {
        const view = usage.meters[meter], numeric = typeof view.limit === "number" && !isNotIncluded(view), percent = numeric ? percentUsed(view.used, view.limit as number) : 0;
        return <div key={meter} className="st-pad flex flex-col gap-2 px-[15px] py-2.5" data-settings-row={meter} data-plan-meter-row={meter}>
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 text-[15px]">{sentence(t(`meters.${meter}`))}</span>
            <span className="shrink-0 text-[13px] text-[var(--st-muted)] tabular-nums">{usageValue(view, t, amount)}</span></div>
          {numeric && <Progress value={percent} aria-label={sentence(t(`meters.${meter}`))} className="h-1.5 bg-[var(--st-line)]" />}
        </div>;
      })}
    </FieldCard>
    <SettingsList groups={[{ id: "plans", label: t("sections.plans"), rows: planRows }]} />
  </div>;
}

/** One plan on a phone: its billing tabs and every limit as a row, with Coming soon in place of a change. */
function PhonePlanView({ planId, usage, onBack }: { planId: PlanId; usage: PlanUsageView; onBack: () => void }) {
  const t = useTranslations("Plans"), allowance = useAllowance();
  const [billing, setBilling] = useState<Billing>("monthly");
  const plan = planCatalog[planId], isCurrent = planId === usage.plan;
  const rows: SettingsListRow[] = usageMeters.map((meter) => ({
    id: meter, kind: "value", icon: meterIcons[meter], label: sentence(t(`meters.${meter}`)), value: allowance(meter, plan.limits[meter]),
  }));
  return <div className="space-y-5" data-plan-detail={planId}>
    <Button type="button" variant="ghost" className="-ms-2 min-h-11 justify-start px-2" onClick={onBack}><ChevronLeft aria-hidden="true" className="size-4" />{t("back")}</Button>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-lg font-semibold">{t(`names.${planId}`)}</h3>
        <p className="text-sm text-muted-foreground">{planId === "free" ? t("freeForever") : t(`billing.${billing}`)}</p>
      </div>
      {isCurrent && <Badge variant="secondary" className="shrink-0">{t("current")}</Badge>}
    </div>
    <BillingTabs value={billing} onChange={setBilling}>
      <div className="space-y-5">
        <SettingsList groups={[{ id: "limits", label: t("sections.limits"), rows }]} />
        {!isCurrent && <Button className="min-h-11 w-full" disabled>{t("comingSoon")}</Button>}
      </div>
    </BillingTabs>
  </div>;
}
