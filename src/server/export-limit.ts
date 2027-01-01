import { getDb } from "@/db/client";
import { message } from "../i18n/messages";
import { chargeRateLimit } from "./request-rate-limit";

const HOUR_MS = 3_600_000, PREFIX = "export:", SWEEP_EVERY = 20;
let charges = 0;

/**
 * A limit on the data files one account makes in an hour, counted across every ministry. The number is set by the deployment
 * (docs/setup/switches.md); left out or unreadable, there is no limit. Per account, so people sharing a connection do not share it.
 * Returns the 429 to answer with, or null to carry on. A failure of the limiter itself never blocks the file.
 */
export async function throttleExport(user: string): Promise<Response | null> {
  const value = process.env.HARVEST_EXPORTS_PER_HOUR?.trim() ?? "";
  if (!/^[1-9]\d{0,6}$/.test(value)) return null;
  try {
    const charge = await chargeRateLimit(getDb(), PREFIX, user, Number(value), HOUR_MS, Date.now(), ++charges % SWEEP_EVERY === 0);
    if (!charge.limited) return null;
    return Response.json({ error: message("Errors.tooManyExportsTryAgain", { minutes: Math.ceil(charge.retryAfter / 60) }) },
      { status: 429, headers: { "Retry-After": String(charge.retryAfter), "Cache-Control": "private, no-store" } });
  } catch { console.error("export_limit_failed"); return null; }
}
