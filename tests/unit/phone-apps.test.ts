import { describe, expect, it } from "vitest";
import { resolveUnifiedPhoneNavigation } from "../../src/lib/unified-navigation";
import { ministryCompactIds, resolveCompactPhone } from "../../src/lib/compact-phone-navigation";
import { phoneAppPresentation, appsFromGroups, drawerOrder, drawerTileIds, drawerTiles, ministryDrawerTiles, movedTile, tileTools, closedPersonalApps, defaultFavorites, ministryAppIds, ministryToolIds, personalAppIds, personalApps, personalExtraApps, type PersonalAppGates } from "../../src/lib/phone-apps";
import { resolveFreePhoneNavigation, type NavFeature } from "../../src/lib/navigation";

const features: NavFeature[] = ["communities", "catalog", "events", "social", "office", "newsletter", "newsletterAutomations", "docs", "linkInBio", "blog", "discover", "giving", "fundraising", "churchReferrals"];
const ministry = (role: string, enabled: NavFeature[] = features) => resolveCompactPhone({ mode: "ministry", nav: resolveUnifiedPhoneNavigation({ tenantId: "demo", role, features: enabled, pathname: "/workspaces/demo/home" }) });

describe("phone dock apps from the compact model", () => {
  it("draws the dock as Home, Inbox, People and the grid from the model's groups, with every pinnable id a real group", () => {
    const model = ministry("owner");
    expect(appsFromGroups(model.fixed, ministryAppIds).map((app) => app.id)).toEqual(["home", "inbox", "people"]);
    const tools = appsFromGroups(model.tools, ministryAppIds);
    for (const id of ministryToolIds) expect(tools.map((app) => app.id), id).toContain(id);
    expect(tools.every((app) => app.href !== null)).toBe(true);
    expect(tools.find((app) => app.id === "more")).toBeUndefined();
  });
  it("shows a viewer only the apps a viewer can open, never a dead link", () => {
    const ids = appsFromGroups(ministry("viewer").tools, ministryAppIds).map((app) => app.id);
    expect(ids).not.toContain("finance");
    expect(ids).not.toContain("newsletter");
  });
  it("orders the default favorites by ministry type and only from ids that can be pinned", () => {
    for (const audience of ["church", "ministry_nonprofit", "evangelist_missionary", "creator", null]) {
      const ids = defaultFavorites(audience);
      expect(ids.length).toBe(4);
      for (const id of ids) expect(ministryAppIds).toContain(id);
    }
    expect(defaultFavorites("church")).not.toEqual(defaultFavorites("creator"));
  });
});

describe("the one app-colour map", () => {
  it("gives the first apps Search suggests (People, Inbox, Projects, Tasks, Calendar, Finance, Giving, Social) eight different hues", () => {
    const tones = ["people", "inbox", "projects", "tasks", "calendar", "finance", "giving", "social"].map((id) => phoneAppPresentation(id).tone);
    expect(new Set(tones).size).toBe(8);
  });
  it("never colours two neighbouring grid apps alike", () => {
    const tones = ministryAppIds.map((id) => phoneAppPresentation(id).tone);
    tones.slice(1).forEach((tone, index) => expect(tone, `${ministryAppIds[index]} and ${ministryAppIds[index + 1]}`).not.toBe(tones[index]));
  });
});

// Synthetic navigation only: the personal dock and grid from the compact model, with each gated screen shown only while its gate is open.
describe("personal dock and grid", () => {
  const open = { connect: true, churches: true, saved: true, communities: true, tools: true };
  const personal = (pathname: string, gates: PersonalAppGates = open, signedIn = true) => {
    const result = resolveFreePhoneNavigation({ tab: "home", signedIn });
    return personalApps(resolveCompactPhone({ mode: "personal", ...result }), pathname, gates);
  };
  it("links Churches, Calendar, Connect, Saved and Communities to their real screens", () => {
    const { fixed, apps } = personal("/account/welcome");
    expect(fixed.map((app) => [app.id, app.href])).toEqual([["home", "/account/welcome"], ["discover", "/discover"], ["connect", "/account/connect"]]);
    const href = Object.fromEntries(apps.map((app) => [app.id, app.href]));
    expect(href).toMatchObject({ churches: "/account/churches", calendar: "/account/calendar", saved: "/account/saved", communities: "/account/communities" });
    expect(href).not.toHaveProperty("prayer");
    expect(apps.find((app) => app.id === "communities")?.label).toBe("communities");
  });
  it("keeps the reference's grid order, and pins only ids the profile accepts", () => {
    const { fixed, apps } = personal("/account/welcome");
    expect(apps.map((app) => app.id)).toEqual(personalAppIds.filter((id) => apps.some((app) => app.id === id)));
    expect(apps.map((app) => app.id)).toEqual(["bible", "library", "notes", "saved", "events", "churches", "communities", "calendar"]);
    for (const app of [...fixed, ...apps].filter((item) => item.pinnable)) expect(personalAppIds as readonly string[]).toContain(app.id);
    expect(fixed.find((app) => app.id === "connect")?.pinnable).toBe(false);
  });
  it("marks the open screen as active", () => {
    for (const [path, id] of [["/account/churches", "churches"], ["/account/calendar", "calendar"], ["/account/saved", "saved"]] as const)
      expect(personal(path).apps.filter((app) => app.active).map((app) => app.id), path).toEqual([id]);
    expect(personal("/account/connect").fixed.find((app) => app.id === "connect")?.active).toBe(true);
    expect(personal("/account/welcome").fixed.find((app) => app.id === "connect")?.active).toBe(false);
  });
  it("hides each gated screen while its gate is closed, never a dead link", () => {
    const shut = personal("/account/welcome", closedPersonalApps);
    expect(shut.fixed.map((app) => app.id)).toEqual(["home", "discover"]);
    const ids = shut.apps.map((app) => app.id);
    for (const id of ["churches", "saved", "communities", "notes", "prayer", "calendar", "serving", "settings"]) expect(ids).not.toContain(id);
    expect(personalAppIds).toContain("settings");
    const noTools = personal("/account/welcome", { ...open, tools: false }).apps.map((app) => app.id);
    for (const id of ["notes", "prayer", "calendar", "serving"]) expect(noTools).not.toContain(id);
    for (const gate of ["connect", "churches", "saved", "communities"] as const) {
      const one = personal("/account/welcome", { ...open, [gate]: false });
      expect([...one.fixed, ...one.apps].map((app) => app.id), gate).not.toContain(gate);
    }
    // No gates passed counts as closed.
    expect(personalApps(resolveCompactPhone({ mode: "personal", ...resolveFreePhoneNavigation({ tab: "home", signedIn: true }) }), "/").fixed.map((app) => app.id)).not.toContain("connect");
  });
  it("sends a visitor to sign in before My communities", () => {
    expect(personal("/discover", open, false).apps.find((app) => app.id === "communities")?.href).toBe(`/sign-in?next=${encodeURIComponent("/account/communities")}`);
  });
});

describe("Serving in the personal dock", () => {
  const gates = { connect: true, churches: true, saved: true, communities: true, tools: true };
  it("is the open tool while its screen is open, with no tile in the grid, and is absent elsewhere", () => {
    expect(personalExtraApps("/account/serving", gates).find((app) => app.id === "serving")).toMatchObject({ active: true, offGrid: true, pinnable: false, href: "/account/serving" });
    expect(personalExtraApps("/account/prayer", gates).find((app) => app.id === "serving")).toBeUndefined();
  });
});

describe("the ministry drawer's twelve tiles", () => {
  const tools = (role: string, enabled: NavFeature[] = features) => appsFromGroups(ministry(role, enabled).tools, ministryAppIds);
  it("are the founder's twelve in the founder's order", () => {
    expect(ministryDrawerTiles.map((tile) => tile.id)).toEqual(["workspace", "finances", "social", "newsletter", "forms", "products", "events", "docs", "files", "public", "reports", "browser"]);
  });
  it("leave no tool outside a tile: every group of the model but the dock's three is behind exactly one", () => {
    const behind = ministryDrawerTiles.flatMap((tile) => [...tile.tools]);
    expect(new Set(behind).size).toBe(behind.length);
    for (const id of ministryCompactIds.filter((id) => !["home", "inbox", "people"].includes(id))) expect(behind, id).toContain(id);
  });
  it("open the tool on screen, else the first of their tools, and pin a tool the favorites store knows", () => {
    const own = tools("owner");
    const workspaceTile = drawerTiles(own).find((tile) => tile.id === "workspace")!;
    expect(workspaceTile).toMatchObject({ pin: "projects", active: false, tools: ["projects", "tasks", "calendar"] });
    expect(workspaceTile.href).toBe(own.find((app) => app.id === "projects")!.href);
    const onTasks = drawerTiles(own.map((app) => ({ ...app, active: app.id === "tasks" }))).find((tile) => tile.id === "workspace")!;
    expect(onTasks).toMatchObject({ active: true, href: own.find((app) => app.id === "tasks")!.href });
    for (const tile of drawerTiles(own)) if (tile.pin) expect(ministryAppIds, tile.id).toContain(tile.pin);
    expect(drawerTiles(own).find((tile) => tile.id === "browser")?.pin ?? null).toBeNull();
  });
  it("leave out a tile with nothing this person can open, and a switched-off tool inside a tile", () => {
    const ids = drawerTiles(tools("viewer")).map((tile) => tile.id);
    expect(ids).not.toContain("finances");
    expect(ids).not.toContain("newsletter");
    const without = drawerTiles(tools("owner", features.filter((feature) => feature !== "communities")));
    expect(without.find((tile) => tile.id === "products")!.tools).not.toContain("communities");
  });
  it("list a tool's whole tile for the header's picker", () => {
    expect(tileTools("tasks")).toEqual(["projects", "tasks", "calendar"]);
    expect(tileTools("people")).toEqual(["people"]);
    expect(tileTools(null)).toEqual([]);
  });
});

describe("a person's own order of the drawer's tiles", () => {
  it("is the founder's until they move one, and keeps every tile", () => {
    expect(drawerOrder(null)).toEqual([...drawerTileIds]);
    expect(movedTile(null, "finances", "workspace").slice(0, 3)).toEqual(["finances", "workspace", "social"]);
    expect([...movedTile(null, "browser", "workspace")].sort()).toEqual([...drawerTileIds].sort());
    expect(movedTile(null, "nothing", "workspace")).toEqual([...drawerTileIds]);
  });
  it("puts a tile the saved order does not name after its usual neighbour, and drops an unknown one", () => {
    expect(drawerOrder(["files", "workspace"])).toEqual(["files", "public", "reports", "browser", "workspace", "finances", "social", "newsletter", "forms", "products", "events", "docs"]);
    expect(drawerOrder(["gone", "browser"])).toContain("browser");
    expect(drawerOrder(["gone"])).not.toContain("gone");
  });
});
