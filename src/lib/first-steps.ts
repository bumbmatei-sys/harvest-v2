import type { Audience } from "./audience";
import type { GoalId } from "./first-run";
import type { NavFeature } from "./navigation";
import type { Permission } from "./permissions";

/**
 * The ministry Home's "First steps" (docs/design/reference/onboarding-new/README.md, "First five minutes"): one table, the goal chosen at the start (or skipped) by the
 * ministry's type. The drawn goal screen is the same for every type; the type makes its difference here. A step ticks itself from what was really done, also when it
 * was done elsewhere, so changing the goal or the type keeps what was done ticked. Each opens the real screen.
 */
export const stepIds = ["people", "form", "followUp", "team", "event", "share", "ways", "gift", "receipt", "community", "post", "invite", "page", "course", "partners", "times", "project", "trip", "replies", "secondPost"] as const;
export type StepId = typeof stepIds[number];

/**
 * Steps that can only be done inside another step (a post needs a community). The staff totals report leaves them out: the difference between the two
 * counts would be a small group. A new step goes here when it needs another one's record (and in `platform_first_week_totals`, which a test compares).
 */
export const containedSteps: Partial<Record<StepId, StepId>> = { post: "community", invite: "community", secondPost: "post", trip: "project", replies: "form", share: "event", followUp: "people" };
export const reportedStepIds = stepIds.filter((id) => !containedSteps[id]);

/** Where a step's "Start" goes, under /workspaces/{id}. */
export const stepPaths: Record<StepId, string> = {
  people: "crm/people", form: "crm/forms/new", followUp: "crm/tasks", team: "settings", event: "events/new", share: "events", ways: "giving/ways-to-give",
  gift: "giving/gifts", receipt: "giving/receipt-settings", community: "communities", post: "communities", invite: "communities", page: "link-in-bio",
  course: "products/new/course", partners: "newsletter/campaigns", times: "church-profile", project: "campaigns/new", trip: "campaigns/new?type=mission_trip",
  replies: "crm/forms", secondPost: "communities",
};

/** What a step needs to be offered: the area switched on here, and the person allowed to act in it. */
export const stepNeeds: Record<StepId, { permission: Permission; feature?: NavFeature }> = {
  people: { permission: "contacts:write" }, form: { permission: "crm:forms_manage" }, followUp: { permission: "tasks:write" }, team: { permission: "members:write" },
  event: { permission: "campaigns:write", feature: "events" }, share: { permission: "campaigns:write", feature: "events" },
  ways: { permission: "giving:manage", feature: "giving" }, gift: { permission: "giving:record", feature: "giving" }, receipt: { permission: "giving:manage", feature: "giving" },
  community: { permission: "communities:manage", feature: "communities" }, post: { permission: "communities:manage", feature: "communities" }, invite: { permission: "communities:manage", feature: "communities" },
  page: { permission: "settings:write", feature: "linkInBio" }, course: { permission: "catalog:manage", feature: "catalog" },
  partners: { permission: "newsletter:campaigns", feature: "newsletter" }, times: { permission: "settings:write" }, project: { permission: "campaigns:write" }, trip: { permission: "campaigns:write" },
  replies: { permission: "crm:forms_manage" }, secondPost: { permission: "communities:manage", feature: "communities" },
};

type Kind = Audience | "none";
type Row = Record<Kind, readonly StepId[]>;
const row = (church: string, ministry_nonprofit: string, evangelist_missionary: string, creator: string, none: string): Row => {
  const list = (value: string) => value.split(" ") as StepId[];
  return { church: list(church), ministry_nonprofit: list(ministry_nonprofit), evangelist_missionary: list(evangelist_missionary), creator: list(creator), none: list(none) };
};

/** Columns: church, ministry or nonprofit, evangelist or missionary (one stored type), creator, no type. */
export const stepTable: Record<GoalId | "skipped", Row> = {
  skipped: row("page times people team", "page project ways team", "partners trip people team", "course page people team", "page people event team"),
  connect: row("people times form followUp", "people project form team", "people partners trip followUp", "people form course followUp", "people form followUp team"),
  events: row("event times people share", "event project share team", "trip event partners share", "event course share people", "event people share team"),
  giving: row("ways gift receipt team", "ways project gift receipt", "ways partners gift trip", "ways gift receipt course", "ways gift receipt team"),
  community: row("community post invite event", "community post invite project", "community post partners trip", "community course post invite", "community post invite event"),
};

const spare: readonly StepId[] = ["people", "team", "form", "followUp", "page", "project", "event", "times"];
export const stepCount = 4;

/**
 * Four steps. One that cannot be opened here is replaced by the next from the "no type" column of the same goal, then from the skipped row and a short spare list,
 * so the card keeps its four while anything is open at all.
 */
export function firstStepIds(goal: GoalId | null, audience: Audience | null, canOpen: (step: StepId) => boolean = () => true): StepId[] {
  const at = goal ?? "skipped", kind = audience ?? "none";
  const wanted = [...stepTable[at][kind], ...stepTable[at].none, ...stepTable.skipped.none, ...spare];
  return [...new Set(wanted)].filter(canOpen).slice(0, stepCount);
}

/** The second list, "Next steps": shown once, after the first is done. Same columns as {@link stepTable}; no step is in both lists of one cell. */
export const nextTable: Record<GoalId | "skipped", Row> = {
  skipped: row("form followUp community", "form followUp community", "form followUp community", "form followUp community", "form followUp community"),
  connect: row("replies page event", "replies page event", "replies page event", "replies page event", "replies page event"),
  events: row("followUp page form", "followUp page people", "followUp page people", "followUp page form", "followUp page form"),
  giving: row("times page people", "page people form", "receipt page people", "page people form", "page people form"),
  community: row("times secondPost page", "secondPost page event", "secondPost page event", "secondPost page event", "secondPost page"),
};

/** With fewer than two steps left there is no second list. */
export const nextStepsAtLeast = 2;

/** The second list as it starts: what is open here and not already done. Empty when fewer than two are left. */
export function nextStepIds(goal: GoalId | null, audience: Audience | null, canOpen: (step: StepId) => boolean, done: (step: StepId) => boolean): StepId[] {
  const steps = nextTable[goal ?? "skipped"][audience ?? "none"].filter((step) => canOpen(step) && !done(step));
  return steps.length < nextStepsAtLeast ? [] : steps;
}
