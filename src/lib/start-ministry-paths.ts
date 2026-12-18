import { audiences, type Audience } from "./audience";
import { navEntries, visibleTo, type NavFeature } from "./navigation";
import { startGoals, type GoalPaths, type GoalPathsByType, type StartGoal } from "./start-ministry";

/** Each goal opens a page of the typed navigation registry (`navEntries`), so a renamed or moved page cannot leave the wizard pointing at a missing route. */
export const goalEntryIds: Record<StartGoal, string> = { people: "people", community: "communities", courses: "courses", giving: "fundraising", campaigns: "campaigns" };

/**
 * Server-side: the goal paths the page hands to the wizard, for each ministry type (the registry itself, with its icons, stays out of the browser bundle).
 * The creator becomes the ministry's owner, so a page counts only when the registry shows it to an owner of that type with the features switched on
 * (`visibleTo`, the sidebar's own rule); otherwise the goal opens Home.
 */
export function goalPathsByType(features: readonly NavFeature[]): GoalPathsByType {
  const forType = (audience: Audience | null): GoalPaths => Object.fromEntries(startGoals.map((goal) => {
    const entry = navEntries.find((item) => item.id === goalEntryIds[goal]);
    return [goal, entry && visibleTo(entry, "owner", audience, features) ? entry.path : null];
  })) as GoalPaths;
  return Object.fromEntries([["none", forType(null)], ...audiences.map((audience) => [audience, forType(audience)] as const)]);
}
