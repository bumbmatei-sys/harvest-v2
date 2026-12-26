import type { Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { errorResponse } from "../http";
import { AccessError } from "../permissions";
import { readBoundedJson } from "../request-json";
import { requireStaff, staffError } from "./require-staff";

const headers = { "Cache-Control": "private, no-store" };
/** Team routes: owners only (everyone else gets the neutral 404), origin on writes, the second check. A refusal to leave no owner is a 409. */
export async function teamResponse(request: Request, run: (db: Database, user: string) => Promise<unknown>, status = 200) {
  try {
    const gate = await requireStaff(request, "team");
    return Response.json(await gate.run(() => run(gate.db, gate.user)), { status, headers });
  } catch (error) {
    const response = errorResponse(isLastOwner(error) ? new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { code: "LAST_OWNER" }) : staffError(error));
    Object.entries(headers).forEach(([k, v]) => response.headers.set(k, v));
    return response;
  }
}
const isLastOwner = (error: unknown): boolean => Boolean(error && typeof error === "object" &&
  (((error as { message?: unknown }).message === "last owner") || isLastOwner((error as { cause?: unknown }).cause)));
export const teamBody = (request: Request) => readBoundedJson(request, 2_048, () => new AccessError(400, message("Errors.checkTheSuppliedDetails"))) as Promise<unknown>;
