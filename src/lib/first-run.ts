import type { Audience } from "./audience";
import { personalHomePath } from "./ministry-landing";

/**
 * First-run onboarding data (founder's mockup docs/design/reference/onboarding/onboarding-reference.html, 19 Dec 2026): the tour slides, the six ministry types with their
 * goals, the personal goals and where each lands. Pure, so the browser, the server page and the tests share one source. Copy lives in messages (Onboarding).
 */
export const personalSlides = ["bible", "church", "community", "course", "serve"] as const;
export const ministrySlides = ["workspace", "people", "projects", "giving", "courses", "inbox"] as const;
export type PersonalSlide = typeof personalSlides[number];
export type MinistrySlide = typeof ministrySlides[number];
/** The illustration each ministry slide draws. */
export const ministrySlideScene = { workspace: "workspace", people: "people", projects: "projects", giving: "giving", courses: "course", inbox: "inbox" } as const;

export type IconKey = "user" | "people" | "church" | "book" | "heart" | "globe" | "mic" | "video" | "grid" | "calendar" | "folder" | "money" | "pen" | "clock";
export const typeIds = ["church", "evangelist", "missionary", "ministry", "creator", "other"] as const;
export type TypeId = typeof typeIds[number];
export const typeIcons: Record<TypeId, IconKey> = { church: "church", evangelist: "mic", missionary: "globe", ministry: "heart", creator: "video", other: "grid" };
/**
 * The six options map onto the ministry types the app stores (src/lib/audience.ts). Evangelist and Missionary share one stored type; "Other" stores none (the type is optional,
 * POST /api/workspaces). The option only chooses the goal choices and the type the new ministry carries.
 */
export const typeAudience: Record<TypeId, Audience | null> = { church: "church", evangelist: "evangelist_missionary", missionary: "evangelist_missionary", ministry: "ministry_nonprofit", creator: "creator", other: null };

/** What a goal opens: a create kind of the phone create menu (`phoneCreateKinds` in navigation.ts), or nothing (Home) where that kind has no create screen yet. */
export type CreateKindId = "person" | "event" | "community" | "campaign" | "form" | "fundraiser" | "course" | "digitalProduct" | "socialPost";
export type Goal = { icon: IconKey; kind: CreateKindId | null; /** The campaign type a project goal drafts as. */ campaign?: "local_outreach" | "mission_trip" | "custom_project" };
export const goals: Record<TypeId, readonly [Goal, Goal, Goal, Goal]> = {
  church: [{ icon: "people", kind: "person" }, { icon: "calendar", kind: "event" }, { icon: "money", kind: null }, { icon: "heart", kind: "community" }],
  evangelist: [{ icon: "globe", kind: "campaign", campaign: "local_outreach" }, { icon: "grid", kind: "form" }, { icon: "clock", kind: null }, { icon: "heart", kind: "fundraiser" }],
  missionary: [{ icon: "globe", kind: "campaign", campaign: "mission_trip" }, { icon: "people", kind: "person" }, { icon: "heart", kind: "fundraiser" }, { icon: "book", kind: "community" }],
  ministry: [{ icon: "folder", kind: "campaign", campaign: "custom_project" }, { icon: "user", kind: "person" }, { icon: "people", kind: null }, { icon: "heart", kind: "fundraiser" }],
  creator: [{ icon: "book", kind: "course" }, { icon: "people", kind: "community" }, { icon: "pen", kind: "socialPost" }, { icon: "folder", kind: "digitalProduct" }],
  other: [{ icon: "folder", kind: "campaign", campaign: "custom_project" }, { icon: "people", kind: "person" }, { icon: "heart", kind: "community" }, { icon: "pen", kind: "socialPost" }],
};

export const personalGoalIds = ["church", "community", "bible", "courses", "serve"] as const;
export type PersonalGoalId = typeof personalGoalIds[number];
export const personalGoalIcons: Record<PersonalGoalId, IconKey> = { church: "church", community: "people", bible: "book", courses: "video", serve: "heart" };
/** Where a personal goal lands; null (the free Home) where no screen exists yet: there is no church finder and no serving page. */
export const personalGoalPath: Record<PersonalGoalId, string | null> = { church: null, community: "/discover?type=community", bible: "/bible", courses: "/discover?type=course", serve: null };
export const personalDestination = (goal: PersonalGoalId | null, fallback: string = personalHomePath) => (goal ? personalGoalPath[goal] : null) ?? fallback;

/**
 * The Personal landing (the mockup's "Your account is ready."): every goal ends on /welcome/ready, which shows the real thing for it. `next` is where "Go to Home" goes (a safe path the
 * server checks again). There is no church Discover type, so Church and Serve show a real community (outreach first for Serve); courses show a course.
 */
export const landingDiscover: Record<Exclude<PersonalGoalId, "bible">, { type: "community" | "course"; category?: string }> = {
  church: { type: "community" }, community: { type: "community" }, courses: { type: "course" }, serve: { type: "community", category: "outreach" } };
export const personalLandingPath = (goal: PersonalGoalId | null, next?: string) => `/welcome/ready?${new URLSearchParams({ ...(goal ? { goal } : {}), ...(next ? { next } : {}) })}`;
/** The Bible landing's verses: the reader holds a sample of the text (no Matthew), so the verse of the day stands in; the highlight colour a tap saves. */
export const landingHighlightColor = "sand" as const;

/** First-run steps, in the mockup's order. */
export const steps = ["welcome", "tour", "email", "verify", "verified", "profile", "pgoal", "type", "org", "mgoal", "plan", "plans", "draft"] as const;
export type Step = typeof steps[number];
export const MINISTRY_STEPS = 5, PERSONAL_STEPS = 2;
/** The wait before a code can be sent again: the server's own cooldown for sign-in codes (otpPolicy.cooldownSeconds), so Resend never fails for being early. The mockup's demo waits 30s. */
export const RESEND_SECONDS = 60;
export const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
