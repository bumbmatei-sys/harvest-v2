import type { Audience } from "./audience";

/**
 * First-run onboarding data (docs/design/reference/onboarding-new/README.md): the tour pages, the six ministry types with their goals, and which app screen
 * each choice pictures. Pure, so the browser and the tests share one source. Copy lives in messages (Onboarding); pictures in public/onboarding.
 */
export const personalSlides = ["bible", "churches", "community", "course", "serving"] as const;
/** The social planner's page joins when its week view is in the app; until then seven true pages. */
export const ministrySlides = ["home", "person", "finances", "page", "products", "community", "browser"] as const;
export type Shot = typeof personalSlides[number] | typeof ministrySlides[number] | "event" | "people" | "followups" | "giving" | "budget" | "course";

export const typeIds = ["church", "evangelist", "missionary", "ministry", "creator", "other"] as const;
export type TypeId = typeof typeIds[number];
/** Evangelist and Missionary share one stored type; "Something else" stores none (the type is optional). */
export const typeAudience: Record<TypeId, Audience | null> = { church: "church", evangelist: "evangelist_missionary", missionary: "evangelist_missionary", ministry: "ministry_nonprofit", creator: "creator", other: null };
export const typeShots: Record<TypeId, Shot> = { church: "people", evangelist: "followups", missionary: "giving", ministry: "budget", creator: "course", other: "home" };

export const goalIds = ["connect", "events", "giving", "community"] as const;
export type GoalId = typeof goalIds[number];
export const goalShots: Record<GoalId, Shot> = { connect: "person", events: "event", giving: "finances", community: "community" };

/** First-run steps, in order. */
export const steps = ["welcome", "tour", "email", "verify", "profile", "type", "goal", "name", "plan"] as const;
export type Step = typeof steps[number];
/** The dots of the ministry's steps: profile, type, goal, name, plan. */
export const ministrySteps = ["profile", "type", "goal", "name", "plan"] as const;
/** The wait before a code can be sent again: the server's own cooldown for sign-in codes, so "Resend" never fails for being early. */
export const RESEND_SECONDS = 60;
export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
