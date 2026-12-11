import { expect, it } from "vitest";
import { holdInvitationToken, invitationTokenFromHash, invitationTokenKey, takeInvitationToken } from "../../src/lib/workspace-invitation-token";
import { workspaceInvitationLink } from "../../src/lib/site-address";

const token = "A".repeat(20) + "b_-" + "9".repeat(20);

it("links to the acceptance page with the token in the fragment only", () => {
  process.env.BETTER_AUTH_URL = "https://app.example.invalid";
  const url = new URL(workspaceInvitationLink(token));
  expect(url.pathname).toBe("/invitations/accept");
  expect(url.search).toBe("");
  expect(invitationTokenFromHash(url.hash)).toBe(token);
});

it("reads a token from the fragment and nothing else", () => {
  expect(invitationTokenFromHash(`#token=${token}`)).toBe(token);
  expect(invitationTokenFromHash(`#other=1&token=${token}`)).toBe(token);
  for (const bad of ["", "#", "#token=", "#token=abc", `#token=${token}x`, `#token=${token.slice(1)}<`, `#${"x".repeat(300)}`])
    expect(invitationTokenFromHash(bad)).toBeNull();
});

it("holds the token for one sign-in round trip and removes it when read", () => {
  const map = new Map<string, string>();
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  expect(holdInvitationToken(storage, token)).toBe(true);
  expect(map.get(invitationTokenKey)).toBe(token);
  expect(takeInvitationToken(storage)).toBe(token);
  expect(map.size).toBe(0);
  expect(takeInvitationToken(storage)).toBeNull();
  map.set(invitationTokenKey, "not a token");
  expect(takeInvitationToken(storage)).toBeNull();
  expect(map.size).toBe(0);
  const refusing = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} };
  expect(holdInvitationToken(refusing, token)).toBe(false);
  expect(takeInvitationToken(refusing)).toBeNull();
  expect(holdInvitationToken(undefined, token)).toBe(false);
});
