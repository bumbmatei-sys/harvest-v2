import { checkInApplied, checkInConflict, checkInList, checkInRecord, checkInRejected, passResponse, type CheckInList, type CheckInPass, type CheckInRecord, type CheckInRequest, type SendOutcome } from "./contract";

export const checkInBase = (tenantId: string, eventId: string) => `/api/workspaces/${encodeURIComponent(tenantId)}/events/${encodeURIComponent(eventId)}`;

type Fetch = typeof fetch;
export type ReadResult<T> = { ok: true; data: T } | { ok: false; status: number };

async function json(response: Response) { return response.json().catch(() => null) as Promise<unknown>; }
const noStore: RequestInit = { cache: "no-store", credentials: "same-origin" };

/** One page of the check-in list. status 0 = no connection. */
export async function listCheckIns(tenantId: string, eventId: string, options: { after?: string | null; q?: string }, run: Fetch = fetch): Promise<ReadResult<CheckInList>> {
  const query = new URLSearchParams();
  if (options.after) query.set("after", options.after);
  if (options.q?.trim()) query.set("q", options.q.trim().slice(0, 100));
  const suffix = query.size ? `?${query}` : "";
  try {
    const response = await run(`${checkInBase(tenantId, eventId)}/check-ins${suffix}`, { ...noStore, headers: { accept: "application/json" } });
    if (!response.ok) return { ok: false, status: response.status };
    const parsed = checkInList.safeParse(await json(response));
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, status: 502 };
  } catch { return { ok: false, status: 0 }; }
}

/**
 * Sends one action. The same clientActionId may be sent any number of times: the server applies it once and answers a repeat with "replayed".
 * A network error, a timeout or a 5xx answer is "offline"/"failed" and leaves the action to be sent again with the same id.
 */
export async function sendCheckIn(tenantId: string, eventId: string, body: CheckInRequest, run: Fetch = fetch): Promise<SendOutcome> {
  let response: Response;
  try {
    response = await run(`${checkInBase(tenantId, eventId)}/check-ins`, { ...noStore, method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  } catch { return { kind: "offline" }; }
  const data = await json(response);
  if (response.status === 200) {
    const applied = checkInApplied.safeParse(data);
    return applied.success ? { kind: applied.data.status, record: applied.data.record } : { kind: "failed", status: 502 };
  }
  if (response.status === 409) {
    const conflict = checkInConflict.safeParse(data);
    return conflict.success ? { kind: "conflict", current: conflict.data.current, attempted: conflict.data.attempted } : { kind: "failed", status: 409 };
  }
  if (response.status === 422) {
    const rejected = checkInRejected.safeParse(data);
    return rejected.success ? { kind: "rejected", error: rejected.data.error } : { kind: "failed", status: 422 };
  }
  return { kind: "failed", status: response.status };
}

/** The signed-in member's own pass for an event they are going to. */
export async function getCheckInPass(tenantId: string, eventId: string, run: Fetch = fetch): Promise<ReadResult<CheckInPass>> {
  try {
    const response = await run(`${checkInBase(tenantId, eventId)}/pass`, { ...noStore, headers: { accept: "application/json" } });
    if (!response.ok) return { ok: false, status: response.status };
    const parsed = passResponse.safeParse(await json(response));
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, status: 502 };
  } catch { return { ok: false, status: 0 }; }
}

/** A failure worth retrying later with the same id: no connection, a timeout or a server error (never a 4xx answer). */
export function retryable(outcome: SendOutcome) {
  return outcome.kind === "offline" || (outcome.kind === "failed" && (outcome.status >= 500 || outcome.status === 408 || outcome.status === 429));
}

/** Marks someone who did not say they were coming as going; the fresh record comes back. Null when nothing was saved. */
export async function sendGoing(tenantId: string, eventId: string, userId: string, run: Fetch = fetch): Promise<CheckInRecord | null> {
  try {
    const response = await run(`${checkInBase(tenantId, eventId)}/check-ins/going`, { ...noStore, method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ userId }) });
    const parsed = response.ok ? checkInRecord.safeParse((await json(response) as { record?: unknown } | null)?.record) : null;
    return parsed?.success ? parsed.data : null;
  } catch { return null; }
}
