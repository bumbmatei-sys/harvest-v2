import { expect, it } from "vitest";
import { screenName } from "../../src/lib/help-screen";

// A report's "screen" detail goes to Harvest staff: it names a screen, never a ministry, a community or a person from the address.
it("takes the screen's name from a fixed list, never from the address's own words", () => {
  expect(screenName("/communities/hope-chapel-springfield")).toBe("Communities");
  expect(screenName("/creators/anna-smith")).toBe("Creators");
  expect(screenName("/workspaces/0b7c6b1e-1111-4222-8333-444455556666/communities/recovery-group/chat")).toBe("Communities");
  expect(screenName("/workspaces/0b7c6b1e-1111-4222-8333-444455556666/crm/people")).toBe("People");
  expect(screenName("/workspaces/0b7c6b1e-1111-4222-8333-444455556666")).toBe("Home");
  expect(screenName("/anna-smith")).toBe("Another screen");
});
