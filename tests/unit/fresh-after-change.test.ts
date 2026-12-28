import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isChange } from "../../src/lib/data-changed";
import { phoneCreateKinds, phoneOnlyCreateKinds } from "../../src/lib/navigation";

/**
 * Nothing saved may wait for a reload to appear (founder, 26 Dec 2026). Back is covered for every kind at once (components/fresh-pages.tsx). What a new
 * kind can still miss is a list that keeps its own copy of the rows, so every Create kind names the files that show its items, and each is checked.
 */
const lists: Record<string, string[]> = {
  task: ["crm/tasks/task-rows", "campaigns/campaign-boards"],
  document: ["docs/docs-screen"], note: ["docs/docs-screen"], upload: ["files/files-screen"],
  event: ["events/events-board"],
  campaign: ["campaigns/campaign-phone-list"],
  person: ["crm/record-grid"], organization: ["crm/record-grid"], pipeline: ["crm/deals/pipeline-settings"], form: ["crm/forms/forms-list"],
  fundraiser: ["fundraising/fundraising-list"],
  expense: ["money/money-screen", "giving/ledger-screen"], gift: ["giving/gifts-screen"],
  socialPost: ["social/planner"], newsletter: ["newsletter/campaigns-list"], automation: ["newsletter/automations-list"], article: ["blog/blog-list"],
  linkInBio: ["link-in-bio/bio-editor"], adCampaign: ["ads/ads-overview"], autoDm: ["social/auto-dm/auto-dm-board"],
  course: ["catalog/catalog-list"], digitalProduct: ["catalog/catalog-list"], community: ["communities/communities-table"],
  followUp: ["crm/tasks/task-rows"], reminder: ["crm/tasks/task-rows"], invite: ["settings/screens/members-screens"], qr: ["connect-admin/ministry-links"],
};
const source = (file: string) => readFileSync(`src/components/${file}.tsx`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
/** Rows copied into plain state keep the first answer for good. */
const copiesRows = /useState(?:<[^()]*>)?\(\s*(?:initial(?:Data|Events)?|initial\.(?:rows|posts|items|entries)|rows|items|entries|automations|given|coming)\s*[),]/;

describe("a saved item shows without a reload", () => {
  it("names the list of every Create kind", () => {
    expect([...phoneCreateKinds, ...phoneOnlyCreateKinds].map((kind) => kind.id).filter((id) => !lists[id])).toEqual([]);
  });
  // The link in bio and pipeline screens are editors that show what they saved themselves.
  it.each([...new Set(Object.values(lists).flat())].filter((file) => file !== "link-in-bio/bio-editor"))("%s takes the server's new rows", (file) => {
    const text = source(file), copy = copiesRows.exec(text)?.[0];
    // A plain copy is fine only where the same file takes the new answer itself.
    const takes = /useOnNewServerData\(|useServerRows\(|\bsetSeen\(|\bsetRows\(initial\)/.test(text);
    expect(copy && !takes ? copy : null).toBeNull();
  });
  it("counts a write to our own API, and nothing else", () => {
    const origin = "https://app.example.test/crm/companies";
    for (const method of ["POST", "put", "PATCH", "DELETE"]) expect(isChange(method, "/api/workspaces/1/companies", origin)).toBe(true);
    expect(isChange("GET", "/api/workspaces/1/companies", origin)).toBe(false);
    expect(isChange("PUT", "https://storage.example.test/api/upload", origin)).toBe(false);
    for (const path of ["/api/web-vitals", "/api/auth/sign-out", "/api/communities/grace/presence"]) expect(isChange("POST", path, origin)).toBe(false);
    expect(isChange("POST", "/sign-in", origin)).toBe(false);
    expect(isChange("TRACE", "/api/workspaces/1/companies", origin)).toBe(false);
  });
  it("does not invalidate pages for background heartbeats or POST lookups", () => {
    const page = "https://app.example.test/account/churches";
    for (const path of [
      "/api/communities/grace/live/meeting/heartbeat",
      "/api/public/churches/map",
      "/api/public/churches/nearby",
      "/api/workspace-invitations/preview",
      "/api/workspaces/ministry/newsletter/recipient-estimate",
      "/api/account/onboarding/resume",
    ]) expect(isChange("POST", path, page)).toBe(false);
    expect(isChange("DELETE", "/api/workspaces/ministry/crm/tasks/task", page)).toBe(true);
  });
});
