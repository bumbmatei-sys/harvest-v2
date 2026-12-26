import { can, type Permission } from "./permissions";

/**
 * The kinds of notice a person can switch off, grouped by area (0335; the database holds the same list). A `locked` kind is something they must know
 * (a serving request or shift change for them, security, a decision on their own request): it is listed as always on and cannot be muted.
 */
export const mutableNoticeKinds = ["task_assigned", "giving_reminder", "volunteer_reminder", "serving_accepted", "serving_declined", "serving_unavailable",
  "doc_mention", "doc_reply", "doc_assigned", "doc_shared", "social_requested", "referral_sent", "referral_withdrawn", "event_changed", "live_reminder"] as const;
export type MutableNoticeKind = typeof mutableNoticeKinds[number];
/** Always told, whatever any switch says: the same list as `notification_kind_locked` (0335). */
export const lockedNoticeKinds = ["volunteer_assigned", "volunteer_changed", "volunteer_cancelled", "volunteer_swap_requested", "ownership_transfer", "social_approved", "social_rejected", "referral_accepted", "referral_declined", "community_warning", "community_appeal_decision", "community_application"] as const;
/** The kinds with a switch that an older switch for a whole area (0207) also turns off. */
export const areaNoticeKinds: Partial<Record<string, readonly MutableNoticeKind[]>> = {
  taskAssignments: ["task_assigned"], volunteers: ["volunteer_reminder", "serving_accepted", "serving_declined", "serving_unavailable"],
  office: ["doc_mention", "doc_reply", "doc_assigned", "doc_shared"], social: ["social_requested"],
};
/** Kinds about the person's own events rather than one ministry: stored without a ministry. */
export const personalNoticeKinds = ["event_changed", "live_reminder"] as const satisfies readonly MutableNoticeKind[];
export const isPersonalNoticeKind = (kind: string) => (personalNoticeKinds as readonly string[]).includes(kind);

export type NoticeKindRow = { /** A kind with a switch, or a label key for what is always on. */ kind: string; locked?: boolean };
export type NoticeKindGroup = { id: "tasks" | "volunteers" | "documents" | "social" | "referrals" | "giving" | "events" | "communities" | "ownership"; rows: NoticeKindRow[] };
const switched = (...kinds: MutableNoticeKind[]): NoticeKindRow[] => kinds.map((kind) => ({ kind }));
const locked = (...kinds: string[]): NoticeKindRow[] => kinds.map((kind) => ({ kind, locked: true }));

/** The switches to show: a ministry's by the person's role and the modules that are on; with no role (the personal app) only their own events. */
export function noticeKindGroups(role: string | null, features: readonly string[]): NoticeKindGroup[] {
  const has = (permission: Permission) => role !== null && can(role, permission);
  const events: NoticeKindRow[] = [...(features.includes("events") ? switched("event_changed") : []), ...(features.includes("livestream") ? switched("live_reminder") : [])];
  const all: (NoticeKindGroup | false)[] = [
    has("tasks:read") && { id: "tasks", rows: switched("task_assigned") },
    has("volunteers:read") && { id: "volunteers", rows: [...switched("volunteer_reminder", ...(has("volunteers:manage") ? ["serving_accepted", "serving_declined", "serving_unavailable"] as const : [])), ...locked("shifts")] },
    has("docs:read") && features.includes("docs") && { id: "documents", rows: switched("doc_mention", "doc_reply", "doc_assigned", "doc_shared") },
    has("social:schedule") && features.includes("social") && { id: "social", rows: [...switched("social_requested"), ...locked("social_decision")] },
    has("followup:work") && features.includes("churchReferrals") && { id: "referrals", rows: [...switched("referral_sent", "referral_withdrawn"), ...locked("referral_decision")] },
    has("giving:record") && features.includes("fundraising") && { id: "giving", rows: switched("giving_reminder") },
    events.length > 0 && { id: "events", rows: events },
    // Community notices reach members with or without a ministry role.
    features.includes("communities") && { id: "communities", rows: locked("community_decisions") },
    has("settings:write") && { id: "ownership", rows: locked("ownership_transfer") },
  ];
  return all.filter((group): group is NoticeKindGroup => group !== false);
}
