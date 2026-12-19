import { describe, expect, it } from "vitest";
import { campaignInput } from "../../src/lib/campaigns";
import messages from "../../messages/en.json";
import { goals, landingDiscover, personalGoalIds, personalLandingPath, typeIds } from "../../src/lib/first-run";
import { draftCall, fallbackPath, parseSavedDraft, savedDraftKinds, savedDraftPath, slugFor } from "../../src/lib/first-run-draft";
import { preferredLanguages } from "../../src/i18n/locale";

describe("first-run draft", () => {
  it("makes URL-safe addresses that fit the catalog and community rules", () => {
    for (const title of ["Summer Outreach 2027", "  Ünïcode & Symbols!!  ", "x", "A".repeat(200), "!!!"]) {
      const slug = slugFor(title, "ab12");
      expect(slug, title).toMatch(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/);
      expect(slug.length).toBeLessThanOrEqual(48);
    }
    expect(slugFor("Summer Outreach", "ab12")).toBe("summer-outreach-ab12");
  });

  it("builds the existing create call for each kind, named as typed", () => {
    const options = { key: "k-1", tail: "ab12" };
    expect(draftCall("person", " Paul Grant ", options)).toEqual({ path: "/contacts", body: { name: "Paul Grant" } });
    const campaign = draftCall("campaign", "Summer outreach", { ...options, campaignType: "local_outreach" })!;
    expect(campaign.path).toBe("/campaigns");
    expect(campaignInput.safeParse(campaign.body).success).toBe(true);
    expect(campaign.headers).toEqual({ "Idempotency-Key": "k-1" });
    expect(draftCall("campaign", "Trip", options)!.body).toMatchObject({ type: "custom_project" });
    expect(draftCall("community", "Grace Youth", options)!.body).toEqual({ name: "Grace Youth", slug: "grace-youth-ab12" });
    expect(draftCall("course", "Foundations", options)!.body).toMatchObject({ kind: "course", title: "Foundations", slug: "foundations-ab12" });
    expect(draftCall("digitalProduct", "Guide", options)!.body).toMatchObject({ kind: "download", title: "Guide" });
    expect(draftCall("fundraiser", "Well fund", options)).toMatchObject({ path: "/fundraising", body: { title: "Well fund" } });
    expect(draftCall("form", "Sign up", options)!.path).toBe("/crm/forms");
  });

  it("opens the real create screen, name filled in, where a name alone cannot make a draft", () => {
    expect(draftCall("event", "Picnic", { key: "k", tail: "t" })).toBeNull();
    expect(draftCall("socialPost", "Hello", { key: "k", tail: "t" })).toBeNull();
    expect(fallbackPath("event", "Family & Friends picnic")).toBe("/events/new?title=Family%20%26%20Friends%20picnic");
    expect(fallbackPath("socialPost", "Hello")).toBe("/social/compose?text=Hello");
    expect(fallbackPath("person", "x")).toBeNull();
  });

  it("round-trips a saved draft and refuses anything else", () => {
    const id = "123e4567-e89b-42d3-a456-426614174000";
    for (const kind of savedDraftKinds) { expect(savedDraftPath(kind, id), kind).toContain(id); expect(parseSavedDraft(`${kind}.${id}`)).toEqual({ kind, id }); }
    for (const bad of [undefined, "", "event." + id, "person.nope", "person." + id + "x", "../person." + id, "person." + id + "/../x"]) expect(parseSavedDraft(bad), String(bad)).toBeNull();
  });

  it("has the draft screen's copy and a title for every goal, and only project goals get tools", () => {
    const copy = messages.Onboarding.draft as unknown as Record<string, unknown> & { titles: Record<string, Record<string, string>> };
    expect(copy.note).toBe("Saved as a draft. Nothing is published or sent.");
    for (const type of typeIds) for (let i = 0; i < 4; i++) expect(copy.titles[type][i], `${type}.${i}`).toBeTruthy();
    const projects = typeIds.flatMap((type) => goals[type].map((goal, i) => (goal.kind === "campaign" ? copy.titles[type][i] : null))).filter(Boolean);
    expect(projects).toEqual(["Create an outreach project", "Create a mission trip", "Create a project", "Create a project"]);
    // The mockup's rule (outreach | project | mission trip in the title) picks the same goals.
    for (const type of typeIds) goals[type].forEach((goal, i) => expect(/outreach|project|mission trip/.test(copy.titles[type][i].toLowerCase()), `${type}.${i}`).toBe(goal.kind === "campaign"));
  });

  it("lands every personal goal on the landing, with a real source for each", () => {
    expect(personalLandingPath("bible", "/account/welcome")).toBe("/welcome/ready?goal=bible&next=%2Faccount%2Fwelcome");
    expect(personalGoalIds.filter((id) => id !== "bible").every((id) => id in landingDiscover)).toBe(true);
    const examples = messages.Onboarding.landing.examples as Record<string, { name: string; meta: string }>;
    for (const id of personalGoalIds.filter((goal) => goal !== "bible")) expect(examples[id].name).toBeTruthy();
  });

  it("offers the seven languages, English first, with a name for each", () => {
    expect(preferredLanguages).toEqual(["en", "ro", "de", "es", "fr", "pt", "sw"]);
    for (const code of preferredLanguages) { expect(messages.Onboarding.languages[code], code).toBeTruthy(); expect(messages.Profile.languages[code], code).toBeTruthy(); }
  });
});
