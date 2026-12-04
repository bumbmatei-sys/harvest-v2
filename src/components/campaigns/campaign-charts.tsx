/** Derived from Shadcn UI Kit item dashboards-block5 (premium), registry retrieved 2026-12-04, approved 2026-12-01 (Studio Admin audit). Kit code; local changes: docs/ui-sources.md. */
import { getFormatter, getLocale, getTranslations } from "next-intl/server";

import { formatCents } from "@/lib/fundraising";
import type { CampaignSummary } from "@/server/dashboard-data";
import type { TrendPoint } from "@/components/crm/reports/report-trend-card";
import { CampaignSplitCard, SplitBar } from "./campaign-split-card";
import { CampaignTrendCard } from "./campaign-trend-card";

/**
 * Charts on the campaign page, in the kit's project dashboard grid (a wide chart beside a narrow card, two rows): Connect scans and responses per day
 * (owners and admins, while intake is on), budget spent of planned, event sign-ups by event day (Events owners and admins) and tasks done and open
 * per department board. Every figure comes from `campaignSummary`, which checks each module's own permission and switch and withholds counts under 5;
 * a block the member may not see is absent, and one with nothing recorded shows the shared empty state. No summary cards (the setup dashboard above
 * already has them), date range picker or export menu.
 */
export async function CampaignCharts({ summary }: { summary: CampaignSummary }) {
  const t = await getTranslations("CampaignCharts"), tb = await getTranslations("CampaignBoards"), tw = await getTranslations("CampaignWizard");
  const format = await getFormatter(), locale = await getLocale();
  const hidden = summary.smallGroupLabel;
  const daily = (rows: { date: string; value: number | null }[], key: string): TrendPoint[] => rows.map((row) => ({ day: row.date, values: { [key]: row.value } }));
  const connect: TrendPoint[] | null = summary.connect ? summary.connect.scans.map((row, index) => ({ day: row.date,
    values: { scans: row.value, responses: summary.connect!.responses[index]?.value ?? null } })) : null;
  const budget = summary.budget;
  const planned = budget ? BigInt(budget.planned[0].value) : 0n, spent = budget ? BigInt(budget.spent[0].value) : 0n;
  const money = (cents: bigint) => budget ? formatCents(cents.toString(), budget.currency, locale) : "";
  const count = (value: number | null) => value === null ? hidden : format.number(value);
  const department = (key: string) => key === "general" ? tb("general") : tw(`departments.${key}` as "departments.volunteers");
  return (
    <section aria-labelledby="campaign-charts-title" className="space-y-4" data-campaign-charts>
      <h2 id="campaign-charts-title" className="text-base font-semibold">{t("title")}</h2>
      <div className="grid gap-4 lg:grid-flow-dense lg:grid-cols-3">
        {connect && <div className="min-w-0 lg:col-span-2">
          <CampaignTrendCard id="campaign-connect" title={t("connect")} caption={t("connectCaption")} dayHeader={t("day")} points={connect} ranged empty={t("noConnect")}
            series={[{ key: "scans", label: t("scans"), color: "var(--primary)", swatch: "bg-primary" }, { key: "responses", label: t("responses"), color: "var(--chart-2)", swatch: "bg-chart-2" }]} />
        </div>}
        <div className="min-w-0">
          {budget ? <CampaignSplitCard id="budget" title={t("budget")} value={money(spent)} note={t("ofPlanned", { planned: money(planned) })}
            barLabel={planned > 0n ? t("budgetBar", { percent: Number((spent * 100n) / planned) }) : undefined}
            parts={planned > 0n ? [
              { label: t("spent"), share: Number(spent > planned ? planned : spent), value: `${Number((spent * 100n) / planned)}%`, swatch: spent > planned ? "bg-destructive" : "bg-primary" },
              { label: spent > planned ? t("over") : t("remaining"), share: spent > planned ? 0 : Number(planned - spent),
                value: money(spent > planned ? spent - planned : planned - spent), swatch: "bg-chart-2" },
            ] : undefined} />
            : <CampaignSplitCard id="budget" title={t("budget")} empty={t("noBudget")} />}
        </div>
        {summary.eventSignups && <div className="min-w-0 lg:col-span-2">
          <CampaignTrendCard id="campaign-signups" title={t("signups")} caption={t("signupsCaption")} dayHeader={t("eventDay")} points={daily(summary.eventSignups, "signups")}
            empty={t("noSignups")} series={[{ key: "signups", label: t("signedUp"), color: "var(--chart-2)", swatch: "bg-chart-2" }]} />
        </div>}
        <div className="min-w-0">
          {summary.tasks.length === 0 ? <CampaignSplitCard id="tasks" title={t("tasks")} empty={t("noBoards")} />
            : <CampaignSplitCard id="tasks" title={t("tasks")}>
              <ul className="space-y-4">
                {summary.tasks.map((row) => {
                  const done = row.done[0]?.value ?? null, open = row.open[0]?.value ?? null;
                  return <li key={row.department} className="space-y-2" data-campaign-department={row.department}>
                    <p className="break-words text-sm font-medium">{department(row.department)}</p>
                    {done !== null && open !== null && done + open > 0
                      ? <SplitBar label={t("tasksBar", { done, open })} parts={[
                        { label: t("done"), share: done, value: count(done), swatch: "bg-primary" },
                        { label: t("open"), share: open, value: count(open), swatch: "bg-chart-2" },
                      ]} />
                      : <p className="text-muted-foreground text-xs">{t("doneOpen", { done: count(done), open: count(open) })}</p>}
                  </li>;
                })}
              </ul>
            </CampaignSplitCard>}
        </div>
      </div>
    </section>
  );
}
