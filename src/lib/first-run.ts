import type { Audience } from "./audience";

/**
 * First-run onboarding data (docs/design/reference/onboarding-new/README.md): the tour pages, the six ministry types with their goals, and which app screen
 * each choice pictures. Pure, so the browser and the tests share one source. Copy lives in messages (Onboarding); each step has one picture component.
 */
export const personalSlides = ["bible", "churches", "community", "course", "serving"] as const;
export const ministrySlides = ["home", "person", "finances", "planner", "page", "products", "community", "browser"] as const;
export const typeIds = ["church", "evangelist", "missionary", "ministry", "creator", "other"] as const;
export type TypeId = typeof typeIds[number];
/** Evangelist and Missionary share one stored type; "Something else" stores none (the type is optional). */
export const typeAudience: Record<TypeId, Audience | null> = { church: "church", evangelist: "evangelist_missionary", missionary: "evangelist_missionary", ministry: "ministry_nonprofit", creator: "creator", other: null };

/** Each ministry page's drawing, and each choice's (docs/design/reference/onboarding-new/ministry-final). */
export const tourPictures = { home: "home", person: "person", finances: "finance", planner: "social", page: "page", products: "products", community: "community", browser: "browser" } as const;
export const typePictures = { church: "Church", evangelist: "Evangelist", missionary: "Missionary", ministry: "Nonprofit", creator: "Creator", other: "Other" } as const;
export const personalPictures = { bible: "bible", churches: "church", community: "together", course: "learn", serving: "serve" } as const;

export const goalIds = ["connect", "events", "giving", "community"] as const;
export type GoalId = typeof goalIds[number];
export const goalPictures = { connect: "Connect", events: "Events", giving: "Giving", community: "Community" } as const;

/** First-run steps, in order. */
export const steps = ["welcome", "tour", "email", "verify", "profile", "type", "goal", "name", "plan"] as const;
export type Step = typeof steps[number];
/** The dots of the ministry's steps: profile, type, goal, name, plan. */
export const ministrySteps = ["profile", "type", "goal", "name", "plan"] as const;
/** The wait before a code can be sent again: the server's own cooldown for sign-in codes, so "Resend" never fails for being early. */
export { RESEND_SECONDS } from "./resend-seconds";
export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
