import { z } from "zod";

/**
 * Event check-in API contract (shared with the server PR that implements it): base /api/workspaces/{tenantId}/events/{eventId}.
 * GET check-ins (list and counts), POST check-ins (one action, idempotent by clientActionId) and GET pass (the member's own pass).
 * Responses are parsed here so a changed server answer fails as "unreadable", never as a wrong screen.
 * Checked against the server PR #479 (head 36808f8, migration 0219): same shapes and error codes. Where it goes beyond the contract:
 * userId is a stable per-sign-up UUID (not necessarily the account id); a 400 answers a malformed body and a 429 (with Retry-After)
 * the rate limit (both handled as "failed": 429 is retried later, 400 is shown as not sent); the routes answer 404 unless
 * HARVEST_EVENT_CHECKINS=1, the switch these screens also follow.
 */
export const rsvpStates = ["going", "maybe", "not_going", "waitlisted"] as const;
export const checkInRecord = z.object({
  userId: z.string().min(1).max(64),
  name: z.string().max(400),
  rsvp: z.enum(rsvpStates),
  /** False only for a member who lost access to the event since answering. */
  eligible: z.boolean().optional(),
  checkedIn: z.boolean(),
  checkedInAt: z.string().max(64).nullable(),
  method: z.enum(["tap", "qr"]).nullable(),
  version: z.number().int().min(0),
});
export type CheckInRecord = z.infer<typeof checkInRecord>;

export const checkInList = z.object({
  items: z.array(checkInRecord).max(500),
  counts: z.object({ checkedIn: z.number().int().min(0), going: z.number().int().min(0) }),
  nextCursor: z.string().max(512).nullable(),
  /** False outside the check-in window: nobody is marked as going then. */
  open: z.boolean().optional(),
});
export type CheckInList = z.infer<typeof checkInList>;

export const checkInActions = ["check_in", "undo"] as const;
export type CheckInAction = (typeof checkInActions)[number];

/** The POST body. Exactly one of userId (a tap on the roster) or passToken (a scanned pass). */
export type CheckInRequest = {
  clientActionId: string; action: CheckInAction; baseVersion: number; occurredAt: string;
} & ({ userId: string; passToken?: never } | { passToken: string; userId?: never });

export const checkInApplied = z.object({ status: z.enum(["applied", "replayed"]), record: checkInRecord });
export const checkInConflict = z.object({
  status: z.literal("conflict"), current: checkInRecord,
  attempted: z.object({ action: z.enum(checkInActions), occurredAt: z.string().max(64) }),
});
export const checkInRejections = ["pass_invalid", "pass_expired", "not_signed_up", "event_not_open", "action_id_reused"] as const;
export type CheckInRejection = (typeof checkInRejections)[number];
export const checkInRejected = z.object({ error: z.enum(checkInRejections) });

export const passResponse = z.object({ token: z.string().min(1).max(2048), expiresAt: z.string().max(64) });
export type CheckInPass = z.infer<typeof passResponse>;

/** What one send came to. "offline" means nothing reached the server (or no answer came back): the action may be sent again with the same id. */
export type SendOutcome =
  | { kind: "applied" | "replayed"; record: CheckInRecord }
  | { kind: "conflict"; current: CheckInRecord; attempted: { action: CheckInAction; occurredAt: string } }
  | { kind: "rejected"; error: CheckInRejection }
  | { kind: "offline" }
  | { kind: "failed"; status: number };

/** Whether a record already shows what an action asks for (a conflict that needs no choice). */
export function matchesAction(record: CheckInRecord, action: CheckInAction) {
  return action === "check_in" ? record.checkedIn : !record.checkedIn;
}
