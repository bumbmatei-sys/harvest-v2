import { describe, expect, it } from "vitest";
import { isSafeSignInReturn, signInDestination } from "../../src/lib/sign-in-destination";

const at = (search: string) => new URLSearchParams(search);

describe("where sign-in sends a person (no connect claim)", () => {
  it("keeps personal=1 on the free personal Home, so old free-app links still land there", () => {
    expect(signInDestination(at("personal=1"))).toBe("/account/welcome");
  });

  it("lets a safe return path win over personal=1", () => {
    expect(signInDestination(at("personal=1&next=%2Faccount%2Fdelete"))).toBe("/account/delete");
    expect(signInDestination(at("personal=1&next=%2Fdiscover"))).toBe("/discover");
  });

  it("brings a visitor who pressed Save on a course back to it, with the save still asked for", () => {
    expect(signInDestination(at(`personal=1&next=${encodeURIComponent("/courses/intro-course?save=1")}`))).toBe("/courses/intro-course?save=1");
  });

  it("ignores an unsafe next, with or without personal=1", () => {
    expect(signInDestination(at("next=https%3A%2F%2Fevil.example.invalid"))).toBe("/");
    expect(signInDestination(at("personal=1&next=%2F%2Fevil.example.invalid"))).toBe("/account/welcome");
  });

  it("leaves the landing rule to decide at / when there is nothing else to go on", () => {
    expect(signInDestination(at(""))).toBe("/");
    expect(signInDestination(at("personal=0"))).toBe("/");
  });

  it("returns to one reading plan, the reader and saved verses, and to nothing shaped like them", () => {
    const plan = "/bible/plans/0f8fad5b-d9cb-469f-a165-70867728950e";
    for (const next of [plan, "/bible/plans", "/bible", "/bible?v=KJV&ref=JHN.1", "/bible?ref=PSA.117", "/bible?ref=1CO.13&verse=4", "/account/bible/saved"]) expect(isSafeSignInReturn(next), next).toBe(true);
    for (const next of [`${plan}?x=1`, `${plan}/`, `${plan}/more`, "/bible/plans/not-an-id", "/bible/plans/../account", "/bible?ref=JHN.1&next=//evil.example.invalid",
      "/bible?v=KJV", "/bible?ref=JHN", "/bible/", "/bibles", "/account/bible/saved?x=1", "/account/bible"]) expect(isSafeSignInReturn(next), next).toBe(false);
  });
  it("returns to a ministry's ownership screen after the fresh sign-in, and nowhere else in the ministry", () => {
    const screen = "/workspaces/0b8f6c1a-2d3e-4f50-9a6b-7c8d9e0f1a2b/crm/people?settings=members/ownership";
    expect(isSafeSignInReturn(screen)).toBe(true);
    for (const next of [`${screen}&next=//evil.example.invalid`, screen.replace("ownership", "invitations"), "/workspaces/x/crm/people?settings=members/ownership", screen.split("?")[0]]) expect(isSafeSignInReturn(next), next).toBe(false);
  });
  it("returns to closing a ministry, or to the closing screen that keeps it", () => {
    const home = "/workspaces/0b8f6c1a-2d3e-4f50-9a6b-7c8d9e0f1a2b/home", close = "/workspaces/0b8f6c1a-2d3e-4f50-9a6b-7c8d9e0f1a2b/crm/people?settings=data/close";
    for (const next of [home, close]) expect(isSafeSignInReturn(next), next).toBe(true);
    for (const next of [`${home}?kept=1`, `${close}&next=//evil.example.invalid`, "/workspaces/x/home", close.replace("close", "danger")]) expect(isSafeSignInReturn(next), next).toBe(false);
  });
  it("accepts the return paths the sign-in page always accepted and nothing else", () => {
    for (const next of ["/discover", "/platform/discover", "/account/delete", "/invitations/accept", "/courses/intro-course", "/courses/intro-course?save=1", "/products/study-guide/learn"]) expect(isSafeSignInReturn(next), next).toBe(true);
    for (const next of ["/workspaces", "/account/welcome", "/sign-in", "//evil.example.invalid", "/courses/intro-course?save=2", "/courses/intro-course?save=1&next=//evil.example.invalid", "/courses/intro-course/learn?save=1", "/products/study-guide?save=1"]) expect(isSafeSignInReturn(next), next).toBe(false);
  });
});

describe("a church profile link", () => {
  const church = "/account/churches/0b9a4a44-1111-4222-8333-944444444444";
  it("is a return path", () => {
    expect(isSafeSignInReturn(church)).toBe(true);
    expect(signInDestination(new URLSearchParams({ personal: "1", next: church }))).toBe(church);
  });
  it.each([`${church}/`, `${church}?x=1`, "/account/churches/", "/account/churches/abc", "/account/churches/../delete", `//elsewhere.example.test${church}`, `https://elsewhere.example.test${church}`])("is not %s", (next) => {
    expect(isSafeSignInReturn(next)).toBe(false);
  });
  it("returns to a ministry's public page and to one of its events, with the answer an email asked about, and to nothing shaped like them", () => {
    for (const next of ["/@grace", "/@grace-church/ministry", "/@grace/events/sunday-gathering", "/@grace/events/sunday-gathering?answer=going", "/@grace/events/a?answer=not-going"]) expect(isSafeSignInReturn(next), next).toBe(true);
    for (const next of ["/@", "/@ab", "/@Grace", "/@grace/", "//@grace", "/@grace/give", "/@grace?answer=going", "/@grace/events", "/@grace/events/", "/@grace/events/a/rsvp", "/@grace/events/a--b",
      "/@grace/events/-a", `/@grace/events/${"a".repeat(81)}`, "/@grace/events/a?answer=maybe", "/@grace/events/a?answer=going&next=//evil.example.invalid", "/@grace/events/a?x=1",
      "/@grace/events/a#x", "/@grace/events/..", "/@grace//evil.example.invalid", "https://evil.example.invalid/@grace"]) expect(isSafeSignInReturn(next), next).toBe(false);
  });
});

describe("the Harvest team's links", () => {
  const token = "a".repeat(43);
  it("returns to the invitation and to the second check, with its setup link", () => {
    for (const next of [`/platform/join?invite=${token}`, "/platform/check", "/platform/check?next=%2Fplatform%2Fdiscover", `/platform/check?setup=${token}`, `/platform/check?next=%2Fplatform&setup=${token}`])
      expect(isSafeSignInReturn(next), next).toBe(true);
    for (const next of ["/platform", "/platform/join", `/platform/join?invite=${token}&next=//evil.example.invalid`, "/platform/check?next=https%3A%2F%2Fevil.example.invalid", "/platform/check?next=%2F%2Fevil.example.invalid", "/platform/check?setup=short", "/platform/team"])
      expect(isSafeSignInReturn(next), next).toBe(false);
  });
});

describe("the app screen a session ran out on (back=)", () => {
  const ministry = "/workspaces/0b8f6c1a-2d3e-4f50-9a6b-7c8d9e0f1a2b";
  const go = (back: string, extra: Record<string, string> = {}) => signInDestination(new URLSearchParams({ ...extra, back }));
  it.each([`${ministry}/crm/people/0b9a4a44-1111-4222-8333-944444444444`, `${ministry}/mail`, `${ministry}/crm/tasks?status=all&assignee=any`, "/account/events",
    "/communities/prayer-circle/chat?channel=0b9a4a44-1111-4222-8333-944444444444"])("returns to %s", (back) => {
    expect(go(back)).toBe(back);
    expect(go(back, { personal: "1" })).toBe(back);
  });
  it.each(["https://evil.example.invalid", "//evil.example.invalid", `${ministry}/../account`, `${ministry}//evil.example.invalid`, "/account/.hidden", "/account/welcome", "/account/welcome?from=%2Fx", "/sign-in", "/api/workspaces",
    `${ministry}/x?y=//z`, "/workspaces/x/home", `${ministry}\\evil`])("ignores %s", (back) => {
    expect(go(back)).toBe("/");
  });
  it("yields to a public return path, and never counts as a followed link", () => {
    expect(go(`${ministry}/mail`, { next: "/discover" })).toBe("/discover");
    expect(isSafeSignInReturn(`${ministry}/mail`)).toBe(false);
  });
});
