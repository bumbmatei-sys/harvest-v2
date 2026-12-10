import { describe, expect, it } from "vitest";
import { communityEmbedBase, toEmbedded, toOwn } from "../../src/lib/community-embed";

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
});
