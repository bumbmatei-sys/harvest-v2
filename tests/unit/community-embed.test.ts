import { describe, expect, it } from "vitest";
import { communityEmbedBase, leavesForOwn, ministryReturn, toEmbedded, toOwn, validReturn } from "../../src/lib/community-embed";

const base = communityEmbedBase("t1", "discover", "grace");
describe("communities inside the ministry app", () => {
  it("builds the ministry address from Discover and from Joined", () => {
    expect(base).toBe("/workspaces/t1/discover/communities/grace");
    expect(communityEmbedBase("t1", "joined", "grace")).toBe("/workspaces/t1/communities/joined/grace");
  });
  it("keeps the member screens in the shell and lets chat, messages and other communities leave", () => {
    expect(toEmbedded("/communities/grace/forum?category=a", "grace", base)).toBe(`${base}/forum?category=a`);
    expect(toEmbedded("/communities/grace/posts/p1", "grace", base)).toBe(`${base}/posts/p1`);
    expect(toEmbedded("/communities/grace", "grace", base)).toBe(base);
    expect(toEmbedded("/communities/grace/chat", "grace", base)).toBeNull();
    expect(toEmbedded("/communities/grace/messages", "grace", base)).toBeNull();
    expect(toEmbedded("/communities/gracefield/forum", "grace", base)).toBeNull();
    expect(toEmbedded("/account/communities", "grace", base)).toBeNull();
  });
  it("maps a ministry address back to the community's own for phones", () => {
    expect(toOwn(`${base}/members/u1`, "grace", base)).toBe("/communities/grace/members/u1");
    expect(toOwn("/elsewhere", "grace", base)).toBe("/communities/grace");
  });
  it("sends a phone back to the ministry page it came from (14 Dec)", () => {
    expect(ministryReturn(communityEmbedBase("t1", "joined", "grace"))).toBe("/workspaces/t1/communities?view=joined");
    expect(ministryReturn(base)).toBe("/workspaces/t1/discover?type=community");
    expect(ministryReturn("/workspaces/t1/communities/joined/grace/forum")).toBeNull();
    expect(ministryReturn("/communities/grace")).toBeNull();
    expect(ministryReturn("/workspaces/../account/communities/joined/grace")).toBeNull();
  });
  it("tells a link to the community's own screens from other links", () => {
    expect(leavesForOwn("/communities/grace/chat", "grace")).toBe(true);
    expect(leavesForOwn("/communities/grace", "grace")).toBe(true);
    expect(leavesForOwn("/communities/gracefield/chat", "grace")).toBe(false);
    expect(leavesForOwn("/account/communities", "grace")).toBe(false);
  });
  it("uses only a stored return that is one of the two ministry pages", () => {
    expect(validReturn("/workspaces/t1/communities?view=joined")).toBe("/workspaces/t1/communities?view=joined");
    expect(validReturn("/workspaces/t1/discover?type=community")).toBe("/workspaces/t1/discover?type=community");
    for (const value of [null, undefined, "", "https://example.com/", "//example.com/x", "/workspaces/t1/crm", "/workspaces/t1/communities?view=joined&x=1", "/account/communities"])
      expect(validReturn(value)).toBeNull();
  });
});
