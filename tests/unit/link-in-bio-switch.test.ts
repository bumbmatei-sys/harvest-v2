import { describe, expect, it } from "vitest";
import { linkInBioEnabled } from "@/server/link-in-bio-mode";

describe("the link in bio switch", () => {
  it("can only be turned off by HARVEST_LINK_IN_BIO, never on", () => {
    expect(linkInBioEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(linkInBioEnabled({ NODE_ENV: "development", HARVEST_LINK_IN_BIO: "disabled" })).toBe(false);
    expect(linkInBioEnabled({ NODE_ENV: "production", HARVEST_ENV: "staging", HARVEST_LINK_IN_BIO: "disabled" })).toBe(false);
    for (const value of ["enabled", "1", "true"]) expect(linkInBioEnabled({ NODE_ENV: "production", HARVEST_ENV: "production", HARVEST_LINK_IN_BIO: value })).toBe(false);
  });
});
