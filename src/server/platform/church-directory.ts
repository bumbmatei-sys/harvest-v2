import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { churchDirectoryListingEnabled } from "../church-directory";
import { errorResponse, verifyOrigin } from "../http";
import { AccessError } from "../permissions";
import { readBoundedJson } from "../request-json";
import { withUser } from "../tenancy";
import { requireStaff } from "./require-staff";

// Founder decision (1 Dec): Harvest admins verify church directory listings after checking them. Only an active platform staff
// admin may read the queue or verify; the database functions re-check the role and write a staff audit row. Staff see public
// listing data only (the published public name and public locations).
const notFound = () => new AccessError(404, message("Errors.workspaceUnavailable"));
const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));
function isNotStaff(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown; cause?: unknown };
  if (e.code === "P0001" && typeof e.message === "string" && e.message.includes("not staff")) return true;
  return isNotStaff(e.cause);
}
async function staff<T>(db: Database, user: string, run: (tx: Parameters<Parameters<typeof withUser>[2]>[0]) => Promise<T>) {
  try { return await withUser(db, user, run); } catch (error) { if (isNotStaff(error)) throw notFound(); throw error; }
}

type ChurchFacts = { name: string | null; addresses: string[] };
export type StaffChurchListing = {
  ministryId: string; name: string; verifiedAt: string | null;
  expired: boolean; changed: boolean; suspended: boolean; reason: string | null;
  method: "website" | "contact" | "manual" | null; evidence: string | null; publicVenues: boolean;
  /** What this row showed, sent back with an approval. */
  seen: string;
  locations: Array<{ name: string; address1: string | null; address2: string | null; city: string; region: string | null; postalCode: string | null; country: string }>;
  /** For a changed listing: what staff approved last and what the church shows now. Public facts only. */
  approved: ChurchFacts | null; current: ChurchFacts | null;
  reports: Array<{ kind: string; detail: string; createdAt: string }>;
  duplicates: Array<{ ministryId: string; name: string }>;
};
const states = z.enum(["pending", "verified", "reported", "suspended"]);

export async function staffChurchDirectoryQueue(db: Database, user: string, rawState: string | null | undefined, limit = 50) {
  const state = states.safeParse(rawState ?? "pending");
  if (!state.success) throw invalid();
  return staff(db, user, async tx => ({
    items: (await tx.execute<{ q: StaffChurchListing[] }>(
      sql`select public.platform_church_directory_queue(${state.data}, ${Math.min(Math.max(limit, 1), 100)}) as q`,
    )).rows[0].q,
  }));
}

const changedSince = () => new AccessError(409, message("Errors.listingChanged"));
function isChanged(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown; cause?: unknown };
  if (e.code === "P0001" && typeof e.message === "string" && e.message.includes("listing changed")) return true;
  return isChanged(e.cause);
}

/** An approval from the screen carries what staff saw (`screen`: the route requires it). */
export async function staffVerifyChurch(db: Database, user: string, tenant: string, raw: unknown, options: { screen?: boolean } = {}) {
  const body = z.object({ verified: z.boolean(), seen: z.string().max(64).optional() }).strict().safeParse(raw), id = z.uuid().safeParse(tenant);
  if (!body.success || !id.success || (options.screen && body.data.verified && !body.data.seen)) throw invalid();
  const done = await staff(db, user, async tx => (await tx.execute<{ r: boolean }>(
    sql`select public.platform_church_directory_verify(${id.data}::uuid, ${body.data.verified}, ${body.data.seen ?? null}) as r`,
  )).rows[0].r).catch((error: unknown) => { if (isChanged(error)) throw changedSince(); throw error; });
  if (!done) throw notFound();
  return { verified: body.data.verified };
}

const decision = z.union([
  z.strictObject({ action: z.enum(["reject", "suspend"]), reason: z.string().trim().min(1).max(500) }),
  z.strictObject({ action: z.literal("dismiss") }),
]);

export async function staffDecideChurch(db: Database, user: string, tenant: string, raw: unknown) {
  const body = decision.safeParse(raw), id = z.uuid().safeParse(tenant);
  if (!body.success || !id.success) throw invalid();
  const reason = "reason" in body.data ? body.data.reason : null;
  const done = await staff(db, user, async tx => (await tx.execute<{ r: boolean }>(
    sql`select public.platform_church_listing_decide(${id.data}::uuid, ${body.data.action}, ${reason}) as r`,
  )).rows[0].r);
  if (!done) throw notFound();
  return { action: body.data.action };
}

const headers = { "Cache-Control": "private, no-store" };
/** Staff route wrapper: off with the directory, origin on writes, a session, a passed second check and the staff admin role; anyone else gets a neutral 404. */
export async function churchStaffResponse(request: Request, write: boolean, run: (db: Database, user: string) => Promise<unknown>) {
  try {
    if (!churchDirectoryListingEnabled()) throw notFound();
    if (write) verifyOrigin(request);
    const gate = await requireStaff(request, "publish", { originChecked: true });
    return Response.json(await gate.run(() => run(gate.db, gate.user)), { headers });
  } catch (error) {
    const response = errorResponse(error);
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  }
}
export const churchStaffBody = (request: Request) => readBoundedJson(request, 4_096, invalid) as Promise<unknown>;
