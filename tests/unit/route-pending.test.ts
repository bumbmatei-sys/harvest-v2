import { describe, expect, it } from "vitest";
import { pendingTarget, SKELETON_DELAY_MS, type ClickFacts } from "../../src/lib/route-pending";

const base: ClickFacts = { button: 0, modifier: false, defaultPrevented: false, href: "/workspaces/t/campaigns", target: null, download: false, inOwnPlaceholder: false, currentHref: "https://app.example/workspaces/t/home" };
const click = (change: Partial<ClickFacts>) => pendingTarget({ ...base, ...change });

describe("when a click starts a page change the skeleton covers (U01-07)", () => {
  it("covers an in-app link to another page", () => {
    expect(click({})).toBe("/workspaces/t/campaigns");
    expect(click({ href: "https://app.example/workspaces/t/crm/people?x=1#top" })).toBe("/workspaces/t/crm/people");
    expect(click({ href: "campaigns" })).toBe("/workspaces/t/campaigns");
  });
  it("leaves out everything that is not a page change", () => {
    expect(click({ href: "/workspaces/t/home?tab=2" })).toBeNull(); // same page, other query
    expect(click({ href: "https://app.example/workspaces/t/home#section" })).toBeNull();
    expect(click({ href: "https://other.example/workspaces/t/campaigns" })).toBeNull();
    expect(click({ href: "mailto:a@example.test" })).toBeNull();
    expect(click({ href: "/api/workspaces/t/giving/ledger/export" })).toBeNull();
    expect(click({ href: "/workspaces/t/files/report.pdf" })).toBeNull();
    expect(click({ download: true })).toBeNull();
    expect(click({ target: "_blank" })).toBeNull();
    expect(click({ button: 1 })).toBeNull();
    expect(click({ modifier: true })).toBeNull();
    expect(click({ href: null })).toBeNull();
    expect(click({ defaultPrevented: true })).toBeNull();
    expect(click({ inOwnPlaceholder: true })).toBeNull(); // the phone bars slide their own placeholder
  });
  it("waits 120 ms so a quick change never flashes it", () => expect(SKELETON_DELAY_MS).toBe(120));
});
