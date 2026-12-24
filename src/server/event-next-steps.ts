import { getTranslations } from "next-intl/server";
import { withFrom, type NextStepAction } from "@/lib/next-step";
import { can } from "./permissions";

/** What usually follows from a saved event, only what this member may do; a cancelled event has nothing next. */
export async function eventNextSteps(role: string, tenantId: string, event: { id: string; title: string; status: string }): Promise<NextStepAction[]> {
  if (event.status === "cancelled") return [];
  const what = (await getTranslations("NextStep"))("what.prepare", { name: event.title });
  const here = `/workspaces/${tenantId}/events/${event.id}`;
  return [
    ...can(role, "tasks:write") ? [{ label: "prepare" as const, kind: "reminder" as const, what }] : [],
    ...can(role, "volunteers:manage") ? [{ label: "assignVolunteers" as const, kind: "volunteers" as const, href: withFrom(`/workspaces/${tenantId}/volunteers`, here) }] : [],
  ];
}
