import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";

type StoreAnalytics = {
  from: string;
  through: string;
  days: { day: string; count: number | null }[];
  items: { id: string; title: string; kind: "course" | "product" | "community"; count: number | null }[];
};

export function readStoreAnalytics(db: Database, user: string, workspace: string) {
  return withTenant(db, user, z.uuid().parse(workspace), "catalog:manage", async (tx, tenant, _role, access) => {
    const unavailable = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    if (access !== "owner" && access !== "admin") throw unavailable();
    const { rows: [row] } = await tx.execute<{ report: StoreAnalytics | null }>(
      sql`select public.store_analytics(${tenant}::uuid) as report`,
    );
    if (!row.report) throw unavailable();
    return row.report;
  });
}
