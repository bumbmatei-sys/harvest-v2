import { expect, it } from "vitest";
import { startersFor, unticked } from "../../src/lib/campaign-starters";

const starters = startersFor("conference", ["marketing_media", "worship_production", "campaign_leadership", "volunteers", "security_medical"]);

it("leaves the last tasks unticked when the plan has less room, and never a milestone", () => {
  expect(unticked(starters, [], null)).toEqual([]);
  expect(unticked(starters, [], 1)).toEqual(["volunteer_rota", "safety_check"]);
  expect(unticked(starters, ["invite_speakers"], 1)).toEqual(["invite_speakers", "safety_check"]);
  expect(unticked(starters, [], 0)).toEqual(["invite_speakers", "volunteer_rota", "safety_check"]);
});
