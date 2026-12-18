import { ministryHomePath } from "./ministry-landing";

/** What a person wants to do first in the Start a ministry wizard. The answer picks the page the new ministry opens on (founder feedback, 18 Dec 2026). */
export const startGoals = ["people", "community", "courses", "giving", "campaigns"] as const;
export type StartGoal = typeof startGoals[number];

const goalPages: Record<StartGoal, string> = { people: "crm/people", community: "communities", courses: "courses", giving: "giving", campaigns: "campaigns" };

/** Where a new ministry opens: the page for the chosen goal, or Home when the goal was skipped. */
export function startMinistryPath(tenantId: string, goal: StartGoal | null) {
  return goal ? `/workspaces/${tenantId}/${goalPages[goal]}` : ministryHomePath(tenantId);
}
