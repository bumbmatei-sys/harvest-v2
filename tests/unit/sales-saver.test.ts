import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSalesSaver, salesFields } from "@/components/catalog/sales-saver";
import type { SalesLanding } from "@/components/catalog/sales-page-editor";

const landing: SalesLanding = { version: 3, subtitle: "", body: null, included: [], aboutHeading: "", aboutBody: "", aboutPhotoId: null, sampleFileIds: [], sampleSourceId: null, faq: [], ctaQuote: "", ctaLabel: "", price: null, sale: null };
const where = { person: "person-1", tenant: "tenant-1", item: "item-1", live: true };
const picture = "6f8a1c3e-2b4d-4c5e-9f10-111213141516";
let sent: Record<string, unknown>[];
const server = () => ({ send: async (body: unknown) => { sent.push(body as Record<string, unknown>); return { ok: true as const, data: { version: 4 } }; }, read: async () => null });

beforeEach(() => {
  sent = [];
  const kept = new Map<string, string>();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key), key: (at: number) => [...kept.keys()][at] ?? null, get length() { return kept.size; } });
});
afterEach(() => vi.unstubAllGlobals());

describe("a live sales page's unpublished words", () => {
  it("keep the \"Look inside\" pictures through a reload, and send them on publishing", async () => {
    createSalesSaver(landing, where, server()).edit((fields) => ({ ...fields, landing: { ...fields.landing, sampleFileIds: [picture] } }), [picture]);
    const again = createSalesSaver(landing, where, server());
    expect(await again.save()).toBe(true);
    expect(sent.map((body) => body.sampleFileIds)).toEqual([[picture]]);
  });
  it("send no pictures when the switch was not used", async () => {
    createSalesSaver(landing, where, server()).edit((fields) => ({ ...fields, landing: { ...fields.landing, subtitle: "New" } }));
    await createSalesSaver(landing, where, server()).save();
    expect("sampleFileIds" in sent[0]).toBe(false);
  });
  it("are not offered when the public page already holds them", () => {
    createSalesSaver(landing, where, server()).edit((fields) => ({ ...fields, landing: { ...fields.landing, subtitle: "Same" } }));
    const again = createSalesSaver({ ...landing, version: 5, subtitle: "Same" }, where, server());
    expect(again.state().older).toBeNull();
    expect(again.dirty()).toBe(false);
    expect(localStorage.length).toBe(0);
  });
  it("are still offered when they differ only by a half-written question", () => {
    createSalesSaver(landing, where, server()).edit((fields) => ({ ...fields, landing: { ...fields.landing, faq: [{ question: "How long?", answer: "" }] } }));
    expect(createSalesSaver({ ...landing, version: 5 }, where, server()).state().older?.fields.landing.faq).toHaveLength(1);
  });
  it("are the person's own", () => {
    createSalesSaver(landing, where, server()).edit((fields) => ({ ...fields, landing: { ...fields.landing, subtitle: "Mine" } }));
    expect(createSalesSaver(landing, { ...where, person: "person-2" }, server()).state().fields).toEqual(salesFields(landing));
  });
});
