import { describe, expect, it } from "vitest";
import { resolveModeNavigation, resolveNavigation } from "../../src/lib/navigation";
import { can } from "../../src/lib/permissions";
import { saveMinistryProfileInput } from "../../src/lib/ministry-profile";
import { addressLine, blankLocation, locationIssues, ministryPageManage, pageIssues, saveBody, toDraft, withoutLocation, withPrimary, type MinistryPageRead } from "../../src/lib/ministry-page";

const tenantId = "00000000-0000-4000-8000-000000000001", root = `/workspaces/${tenantId}`;
const ids = (role: string) => resolveModeNavigation({ tenantId, role, pathname: root, mode: "operations" }).groups.flatMap((group) => group.items.map((item) => item.id));
const loc = (id: string, primary: boolean) => ({ id, name: `Place ${id.slice(-1)}`, address1: "1 Main St", address2: null, city: "Springfield", region: null, postalCode: "12345", country: "US",
  serviceTimes: ["Sunday 10:00"], primary, visibility: "public" as const, mapsHref: "https://maps.example/" });
const read: MinistryPageRead = {
  version: 3, published: true, fields: { logo: "/api/workspaces/t/profile/images/logo" },
  settings: { name: { value: "Grace Church", visibility: "public" }, email: { value: "hi@example.org", visibility: "staff" }, logo: { value: "00000000-0000-4000-8000-0000000000f1", visibility: "public" },
    socialLinks: { value: [{ label: "Videos", url: "https://video.example/grace" }], visibility: "members" }, serviceTimes: { value: ["Sunday 10:00"], visibility: "public" } },
  locations: [loc("00000000-0000-4000-8000-0000000000a1", true), loc("00000000-0000-4000-8000-0000000000a2", false)],
};

describe("ministry page navigation", () => {
  it("shows the Ministry page to owners and admins only, the profile API's rule", () => {
    expect(ids("owner")).toContain("churchProfile");
    expect(ids("admin")).toContain("churchProfile");
    for (const role of ["member", "viewer", "guest"]) expect(ids(role)).not.toContain("churchProfile");
  });
  it("keeps it from a collaborator even with a Settings manage grant (the server refuses collaborators)", () => {
    const role = "collaborator;settings=manage;crm=manage";
    expect(can(role, "settings:write")).toBe(true);
    expect(can(role, ministryPageManage)).toBe(false);
    expect(resolveNavigation({ tenantId, role, pathname: root }).flatMap((group) => group.items.map((item) => item.id))).not.toContain("churchProfile");
    expect(ids(role)).not.toContain("churchProfile");
  });
});

describe("ministry page draft", () => {
  it("round-trips the staff read into a body the server schema accepts, unchanged", () => {
    const body = saveBody(toDraft(read), read.version);
    expect(saveMinistryProfileInput.safeParse(body).success).toBe(true);
    expect(body.fields.name).toEqual({ value: "Grace Church", visibility: "public" });
    expect(body.fields.tradition).toBeNull();
    expect(body.fields.socialLinks).toEqual({ value: [{ label: "Videos", url: "https://video.example/grace" }], visibility: "members" });
    expect(body.locations.map((location) => [location.id, location.primary, location.address2])).toEqual([[read.locations[0].id, true, null], [read.locations[1].id, false, null]]);
  });
  it("leaves an unchanged email or phone out for a non-owner, but still sends a change or a clear", () => {
    const owners: MinistryPageRead = { ...read, settings: { ...read.settings, email: { value: "hi@example.org", visibility: "public" }, phone: { value: "555 0100", visibility: "public" } } };
    const base = toDraft(owners), draft = toDraft(owners);
    draft.text.description.value = "New words";
    const body = saveBody(draft, 3, base);
    expect(body.fields).not.toHaveProperty("email");
    expect(body.fields).not.toHaveProperty("phone");
    expect(body.fields.description).toEqual({ value: "New words", visibility: "staff" });
    expect(saveMinistryProfileInput.safeParse(body).success).toBe(true);
    draft.text.email.value = "";
    draft.text.phone.visibility = "staff";
    const cleared = saveBody(draft, 3, base);
    expect(cleared.fields.email).toBeNull();
    expect(cleared.fields.phone).toEqual({ value: "555 0100", visibility: "staff" });
    expect(saveBody(draft, 3).fields).toHaveProperty("email");
  });
  it("defaults a new page's name to Public and every other field to Staff", () => {
    const draft = toDraft({ version: 0, published: false, fields: {}, settings: {}, locations: [] });
    expect(draft.text.name.visibility).toBe("public");
    expect(draft.text.email.visibility).toBe("staff");
    expect(draft.socialLinks.visibility).toBe("staff");
  });
  it("needs a public name to publish, a label and an https address per link", () => {
    const draft = toDraft(read);
    draft.text.name.visibility = "members";
    draft.socialLinks.items.push({ key: "x", label: "", url: "http://plain.example" });
    draft.text.website.value = "http://not-secure.example";
    const at = pageIssues(draft, 3).map((issue) => `${issue.at}:${issue.kind}`);
    expect(at).toEqual(expect.arrayContaining(["name:publicName", "socialLinks.1.label:required", "website:invalid"]));
    expect(pageIssues(toDraft(read), 3)).toEqual([]);
    // A half-typed address is reported, never thrown (the server's https rule parses it in a refinement).
    const typing = toDraft(read);
    typing.socialLinks.items[0].url = "https:";
    typing.text.website.value = "h";
    expect(() => pageIssues(typing, 3)).not.toThrow();
    expect(pageIssues(typing, 3).map((issue) => issue.at)).toEqual(expect.arrayContaining(["website", "socialLinks.0.url"]));
  });
  it("keeps exactly one primary location", () => {
    const locations = toDraft(read).locations;
    expect(withPrimary(locations, locations[1].key).map((location) => location.primary)).toEqual([false, true]);
    expect(withoutLocation(locations, locations[0].key).map((location) => [location.id, location.primary])).toEqual([[read.locations[1].id, true]]);
  });
  it("checks a location with the server's rules and writes one address line", () => {
    const blank = blankLocation(true);
    expect(locationIssues(blank)).toMatchObject({ name: "required", address1: "required", city: "required", country: "required" });
    const filled = { ...blank, name: "Hall", address1: "2 Elm St", city: "Shelbyville", country: "US", postalCode: "999" };
    expect(locationIssues(filled)).toEqual({});
    expect(addressLine(filled)).toBe("2 Elm St, 999 Shelbyville, US");
  });
});
