import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { message } from "../i18n/messages";
import { chargeRateLimit } from "./request-rate-limit";

const HOUR_MS = 3_600_000, PREFIX = "export:", SWEEP_EVERY = 20;
const SETTING = "HARVEST_EXPORTS_PER_HOUR";
let charges = 0;

/** Files answering a person's privacy request are counted apart, so ordinary downloads never stand in their way. */
export type ExportKind = "data" | "rights";

function perHour() {
  const value = process.env[SETTING]?.trim() ?? "";
  if (/^[1-9]\d{0,6}$/.test(value)) return Number(value);
  if (value) console.warn("export_limit_unreadable", { setting: SETTING });
  return null;
}
const counter = (user: string, kind: ExportKind) => kind === "data" ? user : `${kind}:${user}`;
const refusal = (seconds: number) => Response.json({ error: message("Errors.tooManyExportsTryAgain", { minutes: Math.max(1, Math.ceil(seconds / 60)) }) },
  { status: 429, headers: { "Retry-After": String(seconds), "Cache-Control": "private, no-store" } });

/**
 * A limit on the data files one account makes in an hour, counted across every ministry. The number is set by the deployment
 * (docs/setup/switches.md); left out or unreadable, there is no limit. Per account, so people sharing a connection do not share it.
 * A place is taken before the file is made, so many requests at once cannot pass together, and given back when no file came out: a refusal
 * for lack of permission, or a failure, costs nothing. A failure of the limiter itself never blocks the file.
 */
export async function limitExport(user: string, make: () => Promise<Response>, kind: ExportKind = "data"): Promise<Response> {
  const max = perHour();
  if (max === null) return make();
  const key = counter(user, kind);
  let taken = false;
  try {
    const charge = await chargeRateLimit(getDb(), PREFIX, key, max, HOUR_MS, Date.now(), ++charges % SWEEP_EVERY === 0);
    if (charge.limited) return refusal(charge.retryAfter);
    taken = true;
  } catch { console.error("export_limit_failed"); }
  const giveBack = async () => {
    if (!taken) return;
    try { await getDb().execute(sql`update rate_limits set count = count - 1 where key = ${`${PREFIX}${key}`} and count > 0`); } catch { console.error("export_limit_failed"); }
  };
  try {
    const response = await make();
    if (!response.ok) await giveBack();
    return response;
  } catch (error) { await giveBack(); throw error; }
}

/** The 429 a download would meet now, or null. Counts nothing: a screen asks this before following a download link. */
export async function exportRefusal(user: string, kind: ExportKind = "data"): Promise<Response | null> {
  const max = perHour();
  if (max === null) return null;
  try {
    const now = Date.now();
    const { rows: [row] } = await getDb().execute<{ count: number; last_request: string | number }>(sql`
      select count, last_request from rate_limits where key = ${`${PREFIX}${counter(user, kind)}`} and last_request > ${now - HOUR_MS}`);
    return row && Number(row.count) >= max ? refusal(Math.max(1, Math.ceil((Number(row.last_request) + HOUR_MS - now) / 1000))) : null;
  } catch { console.error("export_limit_failed"); return null; }
}
