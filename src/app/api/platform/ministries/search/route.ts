import { z } from "zod";
import { errorResponse } from "@/server/http";
import { AccessError } from "@/server/permissions";
import { message } from "@/i18n/messages";
import { readBoundedJson } from "@/server/request-json";
import { requireStaff, staffError } from "@/server/platform/require-staff";
import { ministryFilters, ministryList, searchLimited } from "@/server/platform/screens";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
const input = z.object({ search: z.string().trim().min(1).max(100), filter: z.enum(ministryFilters), offset: z.number().int().min(0).max(100_000) }).strict();

/** The team's search of ministries. A POST, so that the words are never in an address. */
export async function POST(request: Request) {
  try {
    const gate = await requireStaff(request, "answer");
    const asked = input.parse(await readBoundedJson(request, 2_048, () => new AccessError(400, message("Errors.checkTheSuppliedDetails"))));
    try {
      return Response.json(await gate.run(() => ministryList(gate.db, gate.user, asked)), { headers });
    } catch (error) {
      if (!searchLimited(error)) throw error;
      return Response.json({ limited: true }, { status: 429, headers });
    }
  } catch (error) {
    const response = errorResponse(staffError(error));
    Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
    return response;
  }
}
