import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { mayRead, overviewBlocks, type OverviewSwitches } from "../../src/server/home-overview";
import { roleToken } from "../../src/lib/access-areas";
import { resolvePhoneNavigation } from "../../src/lib/navigation";

const tenant = "00000000-0000-4000-8000-000000000001";
const on: OverviewSwitches = { communities: true, events: true, giving: true };
const blocks = (access: string, switches = on) => overviewBlocks((permission) => mayRead(tenant, access, permission), switches);

describe("ministry Home overview blocks (Harvest Mobile M3)", () => {
  it("shows an owner every block when every module is on", () => {
    expect(blocks("owner")).toEqual({ communities: true, contacts: true, giving: true, notifications: true, crmTasks: true, campaignTasks: true, events: true });
  });
  it("hides the Contacts figure and giving from a viewer without contacts:read, keeping what viewers read elsewhere", () => {
    const viewer = blocks("viewer");
    expect(viewer.contacts).toBe(false);
    expect(viewer.giving).toBe(false);
    expect(viewer.communities).toBe(true);
    expect(viewer.notifications).toBe(true);
  });
  it("gives a member contacts and tasks but not the giving ledger", () => {
    expect(blocks("member")).toMatchObject({ contacts: true, crmTasks: true, giving: false });
  });
  it("follows a collaborator's area grants: CRM view reads contacts, the Tasks grant reads tasks, nothing else", () => {
    // 0193 copied every CRM grant to the Tasks sub-grant under Office, so a former CRM viewer holds both.
    const crm = blocks(roleToken("collaborator", { crm: "view", tasks: "view" }));
    expect(crm).toMatchObject({ contacts: true, crmTasks: true, notifications: true, communities: false, campaignTasks: false, giving: false });
    expect(blocks(roleToken("collaborator", { crm: "view" }))).toMatchObject({ contacts: true, crmTasks: false, notifications: false });
    expect(blocks(roleToken("collaborator", { office: "manage" }))).toMatchObject({ contacts: false, crmTasks: false });
    const campaigns = blocks(roleToken("collaborator", { campaigns: "view" }));
    expect(campaigns).toMatchObject({ contacts: false, crmTasks: false, notifications: false, campaignTasks: true });
  });
  it("hides a block whose module is switched off, whatever the role", () => {
    expect(blocks("owner", { communities: false, events: false, giving: false })).toMatchObject({ communities: false, events: false, giving: false, contacts: true });
  });
  it("puts Overview first in the phone Home tab, so the Home tab opens it", () => {
    const nav = resolvePhoneNavigation({ tenantId: tenant, role: "viewer", pathname: `/workspaces/${tenant}/home` });
    const home = nav.tabs.find((tab) => tab.id === "home");
    expect(home?.sections.map((section) => section.id)[0]).toBe("overview");
    expect(home?.href).toBe(`/workspaces/${tenant}/home`);
    expect([nav.tab?.id, nav.section?.id, nav.dock]).toEqual(["home", "overview", true]);
  });
});
