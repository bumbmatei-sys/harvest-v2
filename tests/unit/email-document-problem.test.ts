import { describe, expect, it } from "vitest";
import { defaultBrand, emailDocumentSchema, type EmailDocument } from "@/lib/email/blocks";
import { documentProblem } from "@/lib/email/document-problem";
import { templateDocument } from "@/lib/email/templates";

const doc = () => templateDocument("weekly-update", defaultBrand);
const change = (type: string, patch: Record<string, unknown>): EmailDocument => ({ ...doc(), blocks: doc().blocks.map((block) => block.type === type ? { ...block, ...patch } as typeof block : block) });

describe("why an email cannot be saved", () => {
  it("is nothing for an email that can", () => expect(documentProblem(doc())).toBeNull());
  it("names the part with a half-typed link", () => {
    const value = change("hero", { buttonUrl: "htt" });
    expect(documentProblem(value)).toEqual({ at: "part", id: value.blocks.find((block) => block.type === "hero")!.id, type: "hero", why: "link" });
  });
  it("names the cover picture that has no description", () => expect(documentProblem({ ...doc(), cover: { imageUrl: "", fileId: "6f8a1c3e-2b4d-4c5e-9f10-111213141516", alt: "" } })).toEqual({ at: "cover", why: "picture" }));
  it("names the design and the limit on parts", () => {
    expect(documentProblem({ ...doc(), brand: { ...defaultBrand, logoUrl: "htt" } })).toEqual({ at: "design" });
    const many = doc(), block = many.blocks.find((each) => each.type === "text")!;
    many.blocks = Array.from({ length: 51 }, (_, index) => ({ ...block, id: `block${String(index).padStart(3, "0")}` }));
    expect(documentProblem(many)).toEqual({ at: "tooMany" });
  });
  it("never says nothing is wrong where the schema refuses", () => {
    for (const value of [change("hero", { buttonUrl: "http://x" }), { ...doc(), blocks: [] }]) {
      expect(emailDocumentSchema.safeParse(value).success).toBe(false);
      expect(documentProblem(value)).not.toBeNull();
    }
  });
});
