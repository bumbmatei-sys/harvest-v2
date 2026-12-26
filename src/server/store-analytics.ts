import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { ministryTimeZone } from "./ministry-time-zone";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

type StoreAnalytics = {
  /** The ministry's zone, which the days are counted in. */
  timeZone: string;
  from: string;
  through: string;
  days: { day: string; count: number | null }[];
  items: { id: string; title: string; kind: "course" | "product" | "community"; count: number | null }[];
};

export function readStoreAnalytics(db: Database, user: string, workspace: string) {
  return withTenant(db, user, z.uuid().parse(workspace), "catalog:manage", async (tx, tenant, _role, access) => {
    const unavailable = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    if (access !== "owner" && access !== "admin") throw unavailable();
    const timeZone = await ministryTimeZone(tx, tenant);
    await tx.execute(sql`select set_config('app.report_zone', ${timeZone}, true)`);
    const { rows: [row] } = await tx.execute<{ report: StoreAnalytics | null }>(
      sql`select public.store_analytics(${tenant}::uuid) as report`,
    );
    if (!row.report) throw unavailable();
    return { ...row.report, timeZone };
  });
}
