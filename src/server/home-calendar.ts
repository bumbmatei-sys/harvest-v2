import { can } from "@/server/permissions";
import { eventsEnabled } from "@/server/events-mode";

/** The "+ Event" link of the Home Calendar tab: only while events are on and the viewer may manage them. */
export function calendarAddEventHref(tenantId: string, role: string, env: Record<string, string | undefined> = process.env) {
  return eventsEnabled(env) && can(role, "communities:manage") ? `/workspaces/${tenantId}/events/new` : null;
}
