import "server-only";

import type { NotificationPrefs, NotificationTarget } from "../lib/notifications";
import type { LiveControlEvent } from "./community-live-control";
import { workFingerprint } from "./jobs/primitives";

type Scope = { tenantId: string; communityId: string; event: LiveControlEvent };
type Kind = "live_reminder" | "live_started";
type Slot = "one_hour" | "scheduled_start" | "actual_start";
export type LiveInAppNotification = {
  channel: "in_app"; kind: Kind; tenantId: string; communityId: string; eventId: string;
  targetType: Extract<NotificationTarget, "community">; targetId: string;
  slot: Slot; deliverAfter: string; dedupeKey: string;
};

function descriptor({ tenantId, communityId, event }: Scope, kind: Kind, slot: Slot, time: Date): LiveInAppNotification {
  return { channel: "in_app", kind, tenantId, communityId, eventId: event.id, targetType: "community", targetId: communityId, slot, deliverAfter: time.toISOString(),
    dedupeKey: workFingerprint("community-live-notification", { tenantId, communityId, eventId: event.id, kind, slot,
      scheduledStart: kind === "live_reminder" ? event.scheduledStart : null }) };
}

/** Planning contract for the existing C15 notification path. It creates no row, job or delivery. */
export function liveInAppNotificationCandidates(scope: Scope): LiveInAppNotification[] {
  const { event } = scope;
  if (event.state === "live" && event.startedAt !== null) {
    return [descriptor(scope, "live_started", "actual_start", new Date(event.startedAt))];
  }
  if (event.state !== "scheduled") return [];
  const scheduled = new Date(event.scheduledStart);
  return [descriptor(scope, "live_reminder", "one_hour", new Date(+scheduled - 3_600_000)),
    descriptor(scope, "live_reminder", "scheduled_start", scheduled)];
}

/** A future C15 consumer must recheck the current event and grant before inserting an in-app notification. */
export function mayNotifyLiveMember(scope: Scope, candidate: LiveInAppNotification, now: number, recipient: {
  tenantId: string; communityId: string; admitted: boolean; muted: boolean; liveReminders: boolean;
  preferences: Pick<NotificationPrefs, "announcements" | "muted">;
}) {
  return candidate.channel === "in_app" && candidate.tenantId === scope.tenantId && recipient.tenantId === scope.tenantId
    && candidate.communityId === scope.communityId && recipient.communityId === scope.communityId && candidate.eventId === scope.event.id
    && candidate.targetType === "community" && candidate.targetId === scope.communityId && recipient.admitted && !recipient.muted && !recipient.preferences.muted
    && recipient.preferences.announcements && (candidate.kind !== "live_reminder" || recipient.liveReminders)
    && liveInAppNotificationCandidates(scope).some((current) => current.dedupeKey === candidate.dedupeKey
      && current.kind === candidate.kind && current.slot === candidate.slot && current.deliverAfter === candidate.deliverAfter
      && Date.parse(current.deliverAfter) <= now);
}
