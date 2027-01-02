import { describe, expect, it } from "vitest";
import { message } from "../../src/i18n/messages";
import { buildForm, formDefinitionSchema, type FormText } from "../../src/lib/crm-forms";
import { crmFormManifest } from "../../src/server/crm-form-submission";
import { logoOf, type Manifest } from "../../src/components/forms/hosted-form";

const text: FormText = (key, values) => message(`CrmForms.${key}` as Parameters<typeof message>[0], values);
const key = Buffer.alloc(32, 7);
const coverId = "11111111-1111-4111-8111-111111111111";
const logoId = "22222222-2222-4222-8222-222222222222";
const versionId = "33333333-3333-4333-8333-333333333333";

const baseForm = () => buildForm("visitor", { type: "people" }, text, "2027-01-02T00:00:00.000Z");

describe("form media schema (U03-11)", () => {
  it("accepts optional or null coverFileId and logoFileId UUIDs", () => {
    const base = baseForm();
    expect(formDefinitionSchema.safeParse(base).success).toBe(true);
    expect(formDefinitionSchema.safeParse({ ...base, coverFileId: null, logoFileId: null }).success).toBe(true);
    expect(formDefinitionSchema.safeParse({ ...base, coverFileId: coverId, logoFileId: logoId }).success).toBe(true);
    expect(formDefinitionSchema.safeParse({ ...base, coverFileId: "not-a-uuid" }).success).toBe(false);
    expect(formDefinitionSchema.safeParse({ ...base, logoFileId: "javascript:alert(1)" }).success).toBe(false);
  });

  it("keeps gradient cover presets and https logo links working unchanged", () => {
    const base = { ...baseForm(), cover: "dawn" as const, logoUrl: "https://example.org/logo.png" };
    const parsed = formDefinitionSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.cover).toBe("dawn");
      expect(parsed.data.logoUrl).toBe("https://example.org/logo.png");
      expect(parsed.data.coverFileId).toBeUndefined();
      expect(parsed.data.logoFileId).toBeUndefined();
    }
  });
});

describe("crmFormManifest media handling", () => {
  const notice = { version: 1, body: "Notice", hash: "a".repeat(64) };

  it("exposes versioned public media URLs and never leaks raw file UUIDs", () => {
    const definition = { ...baseForm(), coverFileId: coverId, logoFileId: logoId, logoUrl: "https://example.org/fallback.png" };
    const manifest = crmFormManifest({ versionId, ministryName: "Hope Church", definition, hasCover: true, hasLogo: true, notice }, "spring-retreat", key, 1_700_000_000_000);
    expect(manifest.coverUrl).toBe(`/api/f/spring-retreat/media/cover?v=${versionId}`);
    expect(manifest.logoUrl).toBe(`/api/f/spring-retreat/media/logo?v=${versionId}`);
    const raw = JSON.stringify(manifest);
    expect(raw).not.toContain(coverId);
    expect(raw).not.toContain(logoId);
  });

  it("preserves https logoUrl and null coverUrl when no uploaded media is published", () => {
    const definition = { ...baseForm(), cover: "sea" as const, logoUrl: "https://example.org/logo.png" };
    const manifest = crmFormManifest({ versionId, ministryName: "Hope Church", definition, hasCover: false, hasLogo: false, notice }, "spring-retreat", key, 1_700_000_000_000);
    expect(manifest.cover).toBe("sea");
    expect(manifest.coverUrl).toBeNull();
    expect(manifest.logoUrl).toBe("https://example.org/logo.png");
  });
});

describe("logoOf precedence", () => {
  const mk = (logoUrl: string, ministryLogo: boolean): Manifest => ({
    title: "Sunday Visit", description: "", cover: "none", logoUrl, endTitle: "Thanks", endBody: "", ministryName: "Hope Church",
    nameField: null, ownEnd: { title: false, body: false },
    ministry: { handle: "hope-church", kind: "church", city: "Cluj", logo: ministryLogo },
    blocks: [], settings: { buttonLabel: "Submit", startLabel: "Start", showResubmit: false, spamCheck: false, layout: "one", theme: "light", background: "plain", buttonColor: "primary", hiddenCampaign: false, hiddenSource: false, redirectUrl: "" },
    proof: "p",
  });

  it("prefers explicit uploaded or https form logo over ministry logo", () => {
    expect(logoOf(mk(`/api/f/visit/media/logo?v=${versionId}`, true)).src).toBe(`/api/f/visit/media/logo?v=${versionId}`);
    expect(logoOf(mk("https://example.org/custom.png", true)).src).toBe("https://example.org/custom.png");
  });

  it("falls back to ministry logo when form has no explicit logo", () => {
    expect(logoOf(mk("", true)).src).toBe("/@hope-church/photo");
    expect(logoOf(mk("", false)).src).toBe("");
  });
});
