import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The member frame and the screen under it render in one request: both must take the request's one bundle, or members and shelves are read twice.
describe("a community page's bundle", () => {
  it.each(["src/components/communities/community-member-frame.tsx", "src/components/communities/phone/screens.tsx"])("%s reads the cached one", (file) => {
    const source = readFileSync(file, "utf8");
    expect(source).toContain("communityPhoneCached(");
    expect(source).not.toMatch(/\bcommunityPhone\(/);
  });
});
