import { navEntries } from "./navigation";
import { startGoals, type GoalPaths, type StartGoal } from "./start-ministry";

/** Each goal opens a page of the typed navigation registry (`navEntries`), so a renamed or moved page cannot leave the wizard pointing at a missing route. */
export const goalEntryIds: Record<StartGoal, string> = { people: "people", community: "communities", courses: "courses", giving: "fundraising", campaigns: "campaigns" };

/** Server-side: the goal paths the page hands to the wizard (the registry itself, with its icons, stays out of the browser bundle). */
export function goalPaths(): GoalPaths {
  const paths = new Map(navEntries.map((entry) => [entry.id, entry.path]));
  // A missing entry gives an undefined path, which the unit test (a real page route for every goal) catches.
  return Object.fromEntries(startGoals.map((goal) => [goal, paths.get(goalEntryIds[goal])])) as GoalPaths;
}
