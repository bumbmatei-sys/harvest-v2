import type { Audience } from "./audience";
import type { GoalId } from "./first-run";

/**
 * The ministry Home's "First steps" (docs/design/reference/onboarding-new/README.md, "First five minutes"): the list depends on the goal chosen at the start, or on
 * the ministry's type when it was skipped. A step ticks itself from what was really done, also when it was done elsewhere. Each opens the real screen.
 */
export const stepIds = ["people", "form", "followUp", "team", "event", "share", "ways", "gift", "receipt", "community", "post", "invite", "page", "course", "partners"] as const;
export type StepId = typeof stepIds[number];

/** Where a step's "Start" goes, under /workspaces/{id}. */
export const stepPaths: Record<StepId, string> = {
  people: "crm/people", form: "crm/forms/new", followUp: "crm/tasks", team: "settings", event: "events/new", share: "events", ways: "giving/ways-to-give",
  gift: "giving/gifts", receipt: "giving/receipt-settings", community: "communities", post: "communities", invite: "communities", page: "link-in-bio",
  course: "products/new/course", partners: "newsletter/campaigns",
};

const byGoal: Record<GoalId, StepId[]> = {
  connect: ["people", "form", "followUp", "team"],
  events: ["event", "people", "share", "team"],
  giving: ["ways", "gift", "receipt", "team"],
  community: ["community", "post", "invite", "event"],
};

export function firstStepIds(goal: GoalId | null, audience: Audience | null): StepId[] {
  if (goal) return byGoal[goal];
  if (audience === "creator") return ["course", "people", "event", "team"];
  if (audience === "evangelist_missionary") return ["partners", "people", "event", "team"];
  return ["page", "people", "event", "team"];
}
