import { describe, expect, it } from "vitest";
import { articleBlocksImageIds, articleBlocksText, emailDocFromLegacyBody, isArticleBlocksEnvelope } from "@/lib/article-blocks";
import { defaultBrand, emailDocumentSchema } from "@/lib/email/blocks";

describe("article-blocks shared Newsletter engine adapter (point 40)", () => {
  it("converts legacy DocContent articles into a valid EmailDocument without losing text", () => {
    const doc = emailDocFromLegacyBody(
      {
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Sunday update" }] },
          { type: "paragraph", content: [{ type: "text", text: "Grace and peace to everyone." }] },
        ],
      },
      defaultBrand,
    );
    expect(emailDocumentSchema.safeParse(doc).success).toBe(true);
    expect(articleBlocksText(doc, "Grace Fellowship")).toContain("Grace and peace to everyone.");
  });

  it("identifies block envelopes safely and extracts referenced image IDs", () => {
    const doc = emailDocFromLegacyBody(null, defaultBrand);
    const id = "11111111-1111-4111-8111-111111111111";
    const withCover = { ...doc, cover: { fileId: id, imageUrl: "", alt: "Cover" } };
    expect(isArticleBlocksEnvelope({ kind: "harvest-blocks-v1", doc: withCover })).toBe(true);
    expect(isArticleBlocksEnvelope({ type: "doc", content: [] })).toBe(false);
    expect(articleBlocksImageIds(withCover)).toEqual([id]);
  });
});
