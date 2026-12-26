/** The aggregate Store analytics read (#504, public.store_analytics): 30 days ending today, in the ministry's zone; a count of fewer than 5 is withheld (null). */
export type StoreAnalyticsReport = {
  from: string; through: string; timeZone: string;
  days: { day: string; count: number | null }[];
  items: { id: string; title: string; kind: "course" | "product" | "community"; count: number | null }[];
};

/**
 * The headline pair and the top list. Enrolments are courses and downloads, joins are communities; a total that includes a withheld item is
 * withheld too (null), so a hidden small number can never be worked out from the totals. Top items: largest first, withheld last, then by title.
 */
export function storeAnalyticsSummary(report: Pick<StoreAnalyticsReport, "items">) {
  const total = (rows: StoreAnalyticsReport["items"]) => rows.some((row) => row.count === null) ? null : rows.reduce((sum, row) => sum + (row.count ?? 0), 0);
  const enrolments = total(report.items.filter((row) => row.kind !== "community")), joins = total(report.items.filter((row) => row.kind === "community"));
  const top = [...report.items].sort((a, b) => (b.count ?? -1) - (a.count ?? -1) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)).slice(0, 10);
  return { enrolments, joins, top };
}
