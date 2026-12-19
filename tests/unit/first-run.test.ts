import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { audiences } from "../../src/lib/audience";
import { goals, ministrySlides, ministrySlideScene, personalDestination, personalGoalIds, personalGoalPath, personalSlides, typeAudience, typeIds, validEmail } from "../../src/lib/first-run";
import { firstStepPaths } from "../../src/lib/first-run-paths";
import { otpPolicy } from "../../src/server/auth-otp-hash";
import { RESEND_SECONDS } from "../../src/lib/first-run";
import { phoneCreateKinds, type NavFeature } from "../../src/lib/navigation";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the copy is read by path in this test
const copy = messages.Onboarding as Record<string, any>;
const allFeatures: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];

describe("first-run onboarding data (founder's mockup, 19 Dec 2026)", () => {
  it("has the mockup's six ministry types, each mapped to a stored ministry type or none, with four goals", () => {
    expect(typeIds).toEqual(["church", "evangelist", "missionary", "ministry", "creator", "other"]);
    for (const id of typeIds) {
      const audience = typeAudience[id];
      expect(audience === null || (audiences as readonly string[]).includes(audience), id).toBe(true);
      expect(goals[id]).toHaveLength(4);
    }
    expect(typeAudience).toEqual({ church: "church", evangelist: "evangelist_missionary", missionary: "evangelist_missionary", ministry: "ministry_nonprofit", creator: "creator", other: null });
  });

  it("opens only goals that have a real create path in the phone create menu, and leaves the rest on Home", () => {
    const kinds = new Set(phoneCreateKinds.map((kind) => kind.id));
    for (const id of typeIds) for (const goal of goals[id]) if (goal.kind) expect(kinds.has(goal.kind), `${id} ${goal.kind}`).toBe(true);
    const noScreen = typeIds.flatMap((id) => goals[id].map((goal, index) => [id, index, goal.kind] as const)).filter(([, , kind]) => kind === null).map(([id, index]) => `${id}.${index}`);
    expect(noScreen).toEqual(["church.2", "evangelist.2", "ministry.2"]); // Record a gift, Schedule a follow-up, Organize volunteers
  });

  it("resolves each goal to a page of the registry the new owner can see (relative to the ministry), never a local form", () => {
    const paths = firstStepPaths(allFeatures);
    expect(paths.church).toEqual(["/crm/people?create=person", "/events/new", null, "/communities?create=community"]);
    expect(paths.evangelist).toEqual(["/campaigns/new", "/crm/forms/new", null, "/giving/fundraising?create=fundraiser"]);
    expect(paths.creator).toEqual(["/products/new/course", "/communities?create=community", "/social/compose", "/products/new/download"]);
    for (const id of typeIds) for (const path of paths[id]) expect(path === null || path.startsWith("/")).toBe(true);
    // With the module switched off the goal opens Home instead of a missing page.
    expect(firstStepPaths([]).creator[0]).toBeNull();
  });

  it("sends personal goals to real pages, or the free Home where none exists", () => {
    expect(personalGoalIds.map((id) => personalGoalPath[id])).toEqual([null, "/discover?type=community", "/bible", "/discover?type=course", null]);
    expect(personalDestination("bible")).toBe("/bible");
    expect(personalDestination("church")).toBe("/account/welcome");
    expect(personalDestination(null, "/discover")).toBe("/discover");
  });

  it("has the mockup's copy for every screen the data points at (word for word, no scaffolding)", () => {
    for (const id of personalSlides) expect(copy.tour.personal[id].title, id).toBeTruthy();
    for (const id of ministrySlides) { expect(copy.tour.ministry[id].title, id).toBeTruthy(); expect(ministrySlideScene[id]).toBeTruthy(); }
    for (const id of typeIds) { expect(copy.type.types[id]).toBeTruthy(); for (const index of [0, 1, 2, 3]) expect(copy.mgoal.goals[id][index], `${id} ${index}`).toBeTruthy(); }
    for (const id of personalGoalIds) expect(copy.pgoal.goals[id]).toBeTruthy();
    expect(copy.welcome.title).toBe("What brings you here?");
    expect(copy.verified.title).toBe("Email verified");
    expect(copy.plan.ticks).toEqual({ 0: "1 admin and 100 contacts", 1: "1 active project and 50 tasks", 2: "1 community with up to 50 members", 3: "1 active course", 4: "1 form, QR code, event and fundraiser", 5: "500 MB of storage" });
    expect(JSON.stringify(copy)).not.toMatch(/Preview code|Simulated verification|Restart|Demo code|local draft/i);
  });

  it("keeps the Free plan screen equal to the real Free limits", async () => {
    const { planCatalog, MB } = await import("../../src/lib/plan-catalog");
    const free = planCatalog.free.limits;
    expect([free.seats, free.contacts, free.activeProjects, free.tasks, free.communities, free.communityMembers, free.courses, free.activeForms, free.qrCodes, free.activeEvents, free.activeFundraisers, Number(free.storageBytes) / MB])
      .toEqual([1, 100, 1, 50, 1, 50, 1, 1, 1, 1, 1, 500]);
  });

  it("waits as long as the server does before a code can be sent again", () => {
    expect(RESEND_SECONDS).toBe(otpPolicy.cooldownSeconds);
  });

  it("checks the email address the way the screen does", () => {
    expect(validEmail("paul.grant@example.test")).toBe(true);
    expect(["", "paul", "paul@", "paul@example", "paul grant@example.test"].some(validEmail)).toBe(false);
  });
});
