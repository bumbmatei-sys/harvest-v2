import { describe, expect, it } from "vitest";
import { accessAreas, accessLevels, roleToken } from "@/lib/access-areas";
import { audiences } from "@/lib/audience";
import { navEntries, resolveModeNavigation, resolvePhoneNavigation, resolveSidebarTop, type NavFeature, type NavMode } from "@/lib/navigation";
import { roleIds } from "@/lib/permissions";
import { connectionParts, resolveSettingsSections, settingsViewer } from "@/lib/settings-sections";
import { profileMenuEntryIds, resolveUnifiedNavigation } from "@/lib/unified-navigation";

// U03-12: the new menu loses nothing. Whatever the earlier menus offered a person (by role and ministry type, desktop and phone) is in the five
// destinations, the pinned Discover row, or Settings. The routes and their places are listed in docs/acceptance/u03.md.
const features = [...new Set(navEntries.flatMap((entry) => entry.feature ?? []))] as NavFeature[];
const modes: NavMode[] = ["operations", "public", "assistant"];
// Every stored role, and a collaborator with no right at all or with exactly one (each area at each level).
const viewers = [...roleIds, roleToken("collaborator", {}), ...accessAreas.flatMap((area) => accessLevels.map((level) => roleToken("collaborator", { [area]: level })))];

describe.each(["desktop", "phone"] as const)("U03-12 reachability on %s", (screen) => {
  it.each(viewers)("a %s reaches every page the earlier menu offered", (role) => {
    for (const audience of [...audiences, null]) {
      const viewer = { tenantId: "T", role, audience, pathname: "/workspaces/T/home", features };
      const before = screen === "phone" ? resolvePhoneNavigation(viewer).tabs.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.id)))
        : [...modes.flatMap((mode) => resolveModeNavigation({ ...viewer, mode, choice: mode }).groups.flatMap((group) => group.items.map((item) => item.id))), ...(resolveSidebarTop(viewer)?.items.map((item) => item.id) ?? [])];
      const now = resolveUnifiedNavigation({ ...viewer, screen });
      const offered = new Set([...now.destinations.flatMap((destination) => destination.sections.flatMap((section) => section.pages.map((page) => page.id))), ...(now.discover ? [now.discover.id] : []), ...profileMenuEntryIds]);
      expect([...new Set(before)].filter((id) => !offered.has(id)), `${role}, ${audience}`).toEqual([]);
      if (role === "owner") expect(before.length, "the earlier menu is not empty").toBeGreaterThan(20);
    }
  });
});

// The five pages that live in Settings count as reachable above only because Settings offers them: checked here for each person who had one before.
const inSettings = (id: string, role: string) => {
  const sections = new Set(resolveSettingsSections(settingsViewer({ role, hasMinistry: true, features })).map((section) => section.id));
  if (id === "appearance") return sections.has("appearance");
  if (id === "ministrySettings") return sections.has("ministry");
  if (id === "socialAccounts") return sections.has("connections") && connectionParts(role, features).social;
  return sections.has("modules");
};
describe("U03-12: Settings really offers its pages", () => {
  it.each(viewers)("to a %s who had them in the earlier menu", (role) => {
    for (const audience of [...audiences, null]) {
      const viewer = { tenantId: "T", role, audience, pathname: "/workspaces/T/home", features };
      const before = new Set([...modes.flatMap((mode) => resolveModeNavigation({ ...viewer, mode, choice: mode }).groups.flatMap((group) => group.items.map((item) => item.id))),
        ...resolvePhoneNavigation(viewer).tabs.flatMap((tab) => tab.sections.flatMap((section) => section.items.map((item) => item.id)))]);
      expect(profileMenuEntryIds.filter((id) => before.has(id) && !inSettings(id, role)), `${role}, ${audience}`).toEqual([]);
    }
  });
});
