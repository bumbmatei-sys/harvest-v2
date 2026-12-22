import type { Database } from "@/db/client";
import { analyticsQuery, presetRange, previousRange, todayIn, type AnalyticsReport, type SeriesMetric, type SeriesPoint, type Summary } from "@/lib/social/analytics-view";
import type { InboxItem } from "@/lib/social/inbox";
import { readSocialAnalytics } from "./analytics";
import { listInbox } from "./inbox-read";
import type { SocialDeps } from "./registry";

/** What the phone Social Dashboard shows before the browser has asked for anything. The browser then loads the same in its own time zone. */
export type DashboardFirst = {
  report: AnalyticsReport | null; previous: Summary | null; series: Partial<Record<SeriesMetric, SeriesPoint[]>>;
  /** Null when they were not ready in time or not allowed: the browser loads them as before. */
  conversations: InboxItem[] | null;
};

/** Conversations are live provider text: the page does not wait longer than this for them, and then the read is stopped. */
const inboxWaitMs = 800;
/** The figures' reads: no statement runs longer than this, and no further reads start once the whole has taken it. */
const figuresWaitMs = 1_500;
const asSent = <T>(value: unknown) => JSON.parse(JSON.stringify(value)) as T;

async function figures(db: Database, user: string, workspace: string, deps: SocialDeps) {
  const range = presetRange(28, todayIn("UTC")), started = Date.now();
  const read = (window: { from: string; to: string }, metric: SeriesMetric | "engagement") =>
    readSocialAnalytics(db, user, workspace, analyticsQuery(window, "UTC", { kind: "all" }, metric), deps, figuresWaitMs).then((value) => asSent<AnalyticsReport>(value));
  const report = await read(range, "engagement");
  if (Date.now() - started >= figuresWaitMs) return null;
  const wanted: SeriesMetric[] = ["published", report.summary.exposure.metric, "followerChange"];
  const [previous, ...others] = await Promise.all([read(previousRange(range.from, range.to), "published"), ...wanted.map((metric) => read(range, metric))]);
  const series: DashboardFirst["series"] = { engagement: report.series.points };
  wanted.forEach((metric, index) => { series[metric] = others[index].series.points; });
  return { report, previous: previous.summary, series };
}

/** A part that fails, is late or is not allowed is left to the browser, which reports it as before. Everything started here has ended on return. */
export async function socialDashboardFirst(db: Database, user: string, workspace: string, deps: SocialDeps, inbox: boolean): Promise<DashboardFirst> {
  const [read, conversations] = await Promise.all([
    figures(db, user, workspace, deps).catch(() => null),
    inbox ? listInbox(db, user, workspace, { folder: "all" }, deps, AbortSignal.timeout(inboxWaitMs))
      .then((page) => asSent<InboxItem[]>(page.items.slice(0, 3)), () => null) : null,
  ]);
  return { report: read?.report ?? null, previous: read?.previous ?? null, series: read?.series ?? {}, conversations };
}
