import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adjacentTextBlockId, articleBlocksImageIds, articleBlocksText, emailDocFromLegacyBody, isArticleBlocksEnvelope, renderArticleBlocks, scopeArticleBlocksCss, stripBareSlashAt } from "@/lib/article-blocks";
import { aroundAlbum, BlogBodyError, blogImageIds, derivedExcerpt, publishProblems, readingMinutes, sanitizeBlogBody } from "@/lib/blog";
import { docLimits } from "@/lib/docs";
import { artIds, defaultBrand, emailDocumentSchema, rowIcons, type EmailDocument } from "@/lib/email/blocks";
import { rowIconFiles } from "@/lib/email/rows";
import { exportBlogHtml } from "@/server/external-blog-html";

const makeEnvelope = (doc: EmailDocument) => ({ kind: "harvest-blocks-v1" as const, doc });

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

  it("excludes email unsubscribe footer from articleBlocksText", () => {
    const empty = emailDocFromLegacyBody(null, defaultBrand);
    expect(articleBlocksText(empty, "Grace Fellowship")).toBe("");
    expect(articleBlocksText(empty, "Grace Fellowship")).not.toContain("Unsubscribe");
  });

  it("round-trips both harvest-blocks-v1 and legacy DocContent in sanitizeBlogBody and rejects malformed envelopes", () => {
    const doc = emailDocFromLegacyBody(
      { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello blocks" }] }] },
      defaultBrand,
    );
    const env = makeEnvelope(doc);
    const cleaned = sanitizeBlogBody(env);
    expect(cleaned).toEqual({ kind: "harvest-blocks-v1", doc: emailDocumentSchema.parse(doc) });
    expect(sanitizeBlogBody(cleaned)).toEqual(cleaned);

    const legacy = { type: "doc" as const, content: [{ type: "paragraph", content: [{ type: "text", text: "Hello legacy" }] }] };
    expect(sanitizeBlogBody(legacy)).toEqual(legacy);

    for (const bad of [
      { kind: "harvest-blocks-v1" },
      { kind: "harvest-blocks-v1", doc: null },
      { kind: "harvest-blocks-v1", doc: "nope" },
      { kind: "harvest-blocks-v1", doc, extra: true },
      { kind: "harvest-blocks-v1", doc: { version: 2, brand: defaultBrand, blocks: [] } },
      { kind: "harvest-blocks-v1", doc: { ...doc, cover: { fileId: "11111111-1111-4111-8111-111111111111", imageUrl: "", alt: "" } } },
    ]) {
      expect(() => sanitizeBlogBody(bad)).toThrow(BlogBodyError);
    }
  });

  it("rejects harvest-blocks-v1 envelopes exceeding the 512 KiB UTF-8 serialized byte limit with SIZE", () => {
    // Multi-byte UTF-8 characters keep each text block well under per-block limits while crossing 524288 bytes total.
    const chunk = "é".repeat(15000);
    const doc: EmailDocument = {
      version: 2,
      brand: defaultBrand,
      blocks: Array.from({ length: 20 }, (_, i) => ({
        id: `block_${i}`,
        type: "text" as const,
        doc: { type: "doc" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: chunk }] }] },
      })),
    };
    const env = makeEnvelope(doc);
    expect(new TextEncoder().encode(JSON.stringify(env)).byteLength).toBeGreaterThan(docLimits.contentBytes);
    try {
      sanitizeBlogBody(env);
      expect.unreachable("expected BlogBodyError(SIZE)");
    } catch (error) {
      expect(error).toBeInstanceOf(BlogBodyError);
      expect((error as BlogBodyError).reason).toBe("SIZE");
    }
  });

  it("supports derivedExcerpt, readingMinutes, blogImageIds, publishProblems, and aroundAlbum for harvest-blocks-v1", () => {
    const id = "22222222-2222-4222-8222-222222222222";
    const words = Array.from({ length: 210 }, (_, i) => `word${i}`).join(" ");
    const doc: EmailDocument = {
      ...emailDocFromLegacyBody(
        { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] },
        defaultBrand,
      ),
      cover: { fileId: id, imageUrl: "", alt: "Sanctuary cover" },
    };
    const env = makeEnvelope(doc);

    expect(blogImageIds(env)).toEqual([id]);
    expect(derivedExcerpt(null, env)).toContain("word0");
    expect(derivedExcerpt("Custom summary", env)).toBe("Custom summary");
    expect(readingMinutes(env)).toBe(2);
    expect(publishProblems({ title: "Title", slug: "valid-slug", body: env })).toEqual([]);
    expect(aroundAlbum(env)).toEqual({ before: { type: "doc", content: [] }, after: { type: "doc", content: [] } });

    const emptyEnv = makeEnvelope(emailDocFromLegacyBody(null, defaultBrand));
    expect(readingMinutes(emptyEnv)).toBe(0);
    expect(publishProblems({ title: "Title", slug: "valid-slug", body: emptyEnv })).toEqual(["body"]);
    expect(publishProblems({ title: "Title", slug: "valid-slug", body: emptyEnv }, 2)).toEqual([]);
  });

  it("renders harvest-blocks-v1 in exportBlogHtml and renderArticleBlocks, escaping untrusted strings and validating images", () => {
    const id = "33333333-3333-4333-8333-333333333333";
    const doc: EmailDocument = {
      ...emailDocFromLegacyBody(
        { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: '<script>alert("xss")</script> & peace' }] }] },
        defaultBrand,
      ),
      cover: { fileId: id, imageUrl: "", alt: 'Cover "quoted" <tag>' },
    };
    const env = makeEnvelope(doc);

    const ok = exportBlogHtml(env, "wordpress", () => `https://cdn.example.org/img/${id}.jpg`);
    expect(ok.warnings).toEqual([]);
    expect(ok.bodyHtml).not.toContain("<script>");
    expect(ok.bodyHtml).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; peace");
    expect(ok.bodyHtml).toContain(`https://cdn.example.org/img/${id}.jpg`);
    expect(ok.bodyHtml).not.toContain("Unsubscribe");

    const badImg = exportBlogHtml(env, "wordpress", () => "http://insecure.example.org/img.jpg");
    expect(badImg.warnings).toContain("image_unavailable");
    expect(badImg.bodyHtml).not.toContain("insecure.example.org");

    const publicBlog = renderArticleBlocks(doc, {
      images: new Map([[id, `/blog/grace/images/${id}`]]),
      allowBlogPaths: true,
    });
    expect(publicBlog.bodyHtml).toContain(`/blog/grace/images/${id}`);

    const rejectedHttp = renderArticleBlocks(doc, {
      images: new Map([[id, `http://insecure.example.org/${id}.jpg`]]),
      allowBlogPaths: true,
    });
    expect(rejectedHttp.bodyHtml).not.toContain("insecure.example.org");

    const scoped = scopeArticleBlocksCss(publicBlog.css, publicBlog.night);
    expect(scoped).toContain("[data-blog-blocks] .em-pad");
    expect(scoped).toContain(".dark [data-blog-blocks] .em-bg");
    expect(scoped).toContain("@media (prefers-color-scheme:dark){:root:not(.light) [data-blog-blocks] .em-bg");
    expect(scoped).not.toContain("</style>");
  });

  it("shows Harvest's own pictures from a real address on the page, in the feed and on another site, never from the stand-in one", () => {
    const row = { title: "Row", detail: "", url: "" };
    const blocks = [
      ...artIds.map((art, index) => ({ id: `verse-${index}`, type: "verse", text: "Pray without ceasing.", reference: "", imageUrl: "", alt: "", art })),
      { id: "rows-one", type: "facts", items: rowIcons.slice(0, 6).map((icon) => ({ ...row, front: "icon", icon })) },
      { id: "rows-two", type: "facts", items: rowIcons.slice(6).map((icon) => ({ ...row, front: "icon", icon })) },
      { id: "notice", type: "notice", icon: "heart", title: "Later", text: "" },
      { id: "serve", type: "serve", heading: "", items: [{ title: "Kitchen", detail: "" }], buttonLabel: "", url: "" },
      { id: "social", type: "social", links: ["instagram.com/x", "youtube.com/x", "facebook.com/x", "example.org"].map((address) => ({ label: "Us", url: `https://${address}` })) },
    ];
    const doc = emailDocumentSchema.parse({ version: 2, brand: defaultBrand, blocks });
    const names = [...artIds.map((art) => `${art}.jpg`), ...Object.values(rowIconFiles), "social-instagram.png", "social-youtube-dark.png", "social-facebook.png", "social-web.png"];
    const standIn = /example\.(test|invalid)/;

    const page = renderArticleBlocks(doc, { allowBlogPaths: true }).bodyHtml;
    expect(page).not.toMatch(standIn);
    for (const name of names) expect(page, name).toMatch(new RegExp(`["']/email/${name}["']`));

    const feed = renderArticleBlocks(doc, { assetOrigin: "https://app.example.org" }).bodyHtml;
    expect(feed).not.toMatch(standIn);
    for (const name of names) expect(feed, name).toContain(`https://app.example.org/email/${name}`);
    expect(feed).not.toMatch(/["']\/email\//);

    const unknown = renderArticleBlocks(doc).bodyHtml;
    expect(unknown).not.toMatch(standIn);
    expect(unknown).not.toContain("/email/");
    expect(unknown).toContain("Pray without ceasing.");
  });

  it("finds adjacent text blocks across non-text blocks and strips only a bare slash paragraph trigger", () => {
    const blocks: EmailDocument["blocks"] = [
      { id: "t1", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }] } },
      { id: "d1", type: "divider" },
      { id: "t2", type: "text", doc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Two" }] }] } },
    ];
    expect(adjacentTextBlockId(blocks, "t1", -1)).toBeNull();
    expect(adjacentTextBlockId(blocks, "t1", 1)).toBe("t2");
    expect(adjacentTextBlockId(blocks, "t2", -1)).toBe("t1");
    expect(adjacentTextBlockId(blocks, "t2", 1)).toBeNull();
    expect(adjacentTextBlockId(blocks, "missing", 1)).toBeNull();

    const slashDoc = {
      type: "doc" as const,
      content: [
        { type: "paragraph" as const, content: [{ type: "text" as const, text: "Keep this / slash" }] },
        { type: "paragraph" as const, content: [{ type: "text" as const, text: "/" }] },
      ],
    };
    expect(stripBareSlashAt(slashDoc, 1)).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Keep this / slash" }] },
        { type: "paragraph" },
      ],
    });
    expect(stripBareSlashAt(slashDoc, 0)).toBe(slashDoc);
    expect(stripBareSlashAt(slashDoc, 5)).toBe(slashDoc);
  });

  it("relaxes blog_posts_body in migration 0428, schema, and snapshot for harvest-blocks-v1 without breaking legacy doc rows", () => {
    const sql = readFileSync("drizzle/0428_blog_posts_body_blocks.sql", "utf8");
    const schema = readFileSync("src/db/schema.ts", "utf8");
    const snapshot = JSON.parse(readFileSync("drizzle/meta/0428_snapshot.json", "utf8")) as {
      tables: Record<string, { checkConstraints: Record<string, { value: string }> }>;
    };
    const snapshotCheck = snapshot.tables["public.blog_posts"].checkConstraints.blog_posts_body.value;
    const schemaLine = schema.split("\n").find((line) => line.includes('check("blog_posts_body"')) ?? "";

    expect(sql).toContain('DROP CONSTRAINT "blog_posts_body"');
    expect(sql).toContain('ADD CONSTRAINT "blog_posts_body" CHECK');

    for (const source of [sql, schemaLine, snapshotCheck]) {
      const normalized = source.toLowerCase().replace(/\s+/g, " ");
      expect(normalized).toContain("jsonb_typeof(");
      expect(normalized).toContain("<= 524288");
      expect(normalized).toContain("->>'type' = 'doc'");
      expect(normalized).toContain("->>'kind' = 'harvest-blocks-v1'");
      expect(normalized).toContain("->'doc') = 'object'");
      expect(normalized).toContain("->'doc'->'blocks') = 'array'");
    }
  });
});
