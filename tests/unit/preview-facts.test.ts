import { describe, expect, it } from "vitest";
import { previewFacts } from "@/server/ministry-profile";

const read = (published: boolean) => ({ details: { denomination: "Baptist" }, hidden: [], published });

describe("the editor preview's facts", () => {
  it("shows none for a published page whose ministry profile is unpublished", () => expect(previewFacts(read(false), "published")).toBeNull());
  it("shows the public facts of a draft, and of a published page with a published profile", () => {
    expect(previewFacts(read(false), "draft")).toMatchObject({ denomination: "Baptist" });
    expect(previewFacts(read(true), "published")).toMatchObject({ denomination: "Baptist" });
  });
});
