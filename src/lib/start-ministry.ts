import { ministryHomePath } from "./ministry-landing";

/** What a person wants to do first in the Start a ministry wizard. The answer picks the page the new ministry opens on (founder feedback, 18 Dec 2026). */
export const startGoals = ["people", "community", "courses", "giving", "campaigns"] as const;
export type StartGoal = typeof startGoals[number];
/** Each goal's page path inside a ministry, from the navigation registry (see start-ministry-paths.ts); null when the owner would not see that page. */
export type GoalPaths = Record<StartGoal, string | null>;
/** Goal paths per ministry type; `none` is the skipped type. The page of a type the owner cannot see for that type is null. */
export type GoalPathsByType = Record<string, GoalPaths>;

/** Where a new ministry opens: the page for the chosen goal when the new owner can see it, otherwise Home (also when the goal or the type was skipped). */
export function startMinistryPath(tenantId: string, goal: StartGoal | null, paths: GoalPaths) {
  const page = goal ? paths[goal] : null;
  return page ? `/workspaces/${tenantId}${page}` : ministryHomePath(tenantId);
}
