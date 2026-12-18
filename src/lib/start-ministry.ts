import { ministryHomePath } from "./ministry-landing";

/** What a person wants to do first in the Start a ministry wizard. The answer picks the page the new ministry opens on (founder feedback, 18 Dec 2026). */
export const startGoals = ["people", "community", "courses", "giving", "campaigns"] as const;
export type StartGoal = typeof startGoals[number];
/** Each goal's page path inside a ministry, from the navigation registry (see start-ministry-paths.ts). */
export type GoalPaths = Record<StartGoal, string>;

/** Where a new ministry opens: the page for the chosen goal, or Home when the goal was skipped. */
export function startMinistryPath(tenantId: string, goal: StartGoal | null, paths: GoalPaths) {
  return goal ? `/workspaces/${tenantId}${paths[goal]}` : ministryHomePath(tenantId);
}
