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

  it("ignores an unsafe next, with or without personal=1", () => {
    expect(signInDestination(at("next=https%3A%2F%2Fevil.example.invalid"))).toBe("/");
    expect(signInDestination(at("personal=1&next=%2F%2Fevil.example.invalid"))).toBe("/account/welcome");
  });

  it("leaves the landing rule to decide at / when there is nothing else to go on", () => {
    expect(signInDestination(at(""))).toBe("/");
    expect(signInDestination(at("personal=0"))).toBe("/");
  });

  it("accepts the return paths the sign-in page always accepted and nothing else", () => {
    for (const next of ["/discover", "/platform/discover", "/account/delete", "/invitations/accept", "/courses/intro-course", "/products/study-guide/learn"]) expect(isSafeSignInReturn(next), next).toBe(true);
    for (const next of ["/workspaces", "/account/welcome", "/sign-in", "//evil.example.invalid"]) expect(isSafeSignInReturn(next), next).toBe(false);
  });
});
