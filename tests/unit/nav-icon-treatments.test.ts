import { describe, expect, it } from "vitest";
import { Activity, Bell, BookOpen, Compass, Info, LibraryBig, ListChecks, Palette, PenLine, Settings, UsersRound, type LucideIcon } from "lucide-react";
import { freeRail, freeTabs, navEntries, phoneTabs } from "@/lib/navigation";
import { BOLD, SOLID_ALLOWLIST, activeIconTreatment } from "@/components/phone-nav/nav-icon";

// Every icon the phone tabs, section menus and page pills can show: the navigation registry, the free app's tabs and pages, and the view pills.
const registry = new Set<LucideIcon>([
  ...navEntries.map((entry) => entry.icon as LucideIcon), ...phoneTabs.map((tab) => tab.icon), ...freeRail.map((item) => item.icon),
  ...freeTabs.flatMap((tab) => [tab.icon, ...tab.sections.flatMap((section) => section.pages.map((page) => page.icon))]),
  Compass, ListChecks, PenLine, LibraryBig, UsersRound,
]);
const solid = new Set(SOLID_ALLOWLIST);
const name = (icon: LucideIcon) => icon.displayName ?? "?";

describe("open-state nav icon treatments", () => {
  it("covers the whole registry", () => expect(registry.size).toBeGreaterThan(60));

  it("gives every registry icon an explicit treatment or the soft default, and solid only to allowlisted icons", () => {
    for (const icon of registry) {
      const treatment = activeIconTreatment(icon);
      if (typeof treatment === "object") { if (treatment.as === "solid") expect(solid.has(treatment.swap), `${name(icon)} swaps to an unlisted solid icon`).toBe(true); continue; }
      expect(["solid", "soft", "bold"], name(icon)).toContain(treatment);
      if (treatment === "solid") expect(solid.has(icon), `${name(icon)} is solid but not allowlisted`).toBe(true);
    }
  });

  it("defaults an unknown icon to soft, never solid", () => {
    expect(activeIconTreatment(Bell)).toBe("solid");
    for (const icon of [Info, Settings, Palette, BookOpen]) expect(activeIconTreatment(icon), name(icon)).toBe("soft");
    expect(activeIconTreatment(Activity)).toBe("bold");
  });

  it("keeps the solid and bold lists apart and free of duplicates", () => {
    expect(new Set(SOLID_ALLOWLIST).size).toBe(SOLID_ALLOWLIST.length);
    expect(new Set(BOLD).size).toBe(BOLD.length);
    for (const icon of BOLD) expect(solid.has(icon), name(icon)).toBe(false);
  });
});
