import { describe, expect, it } from "vitest";
import { freeRail } from "@/lib/navigation";
import { phoneAppPresentation } from "@/lib/phone-apps";

// The desktop rail draws each entry with `phoneAppPresentation(id).icon` (free-member-shell.tsx), the phone grid's own map; an id the map does not know would be drawn as More.
describe("desktop rail icons", () => {
  it("has a phone icon of its own for every entry but the profile", () => {
    const more = phoneAppPresentation("more").icon;
    expect(freeRail.filter((entry) => entry.id !== "profile" && phoneAppPresentation(entry.id).icon === more).map((entry) => entry.id)).toEqual([]);
  });
});
