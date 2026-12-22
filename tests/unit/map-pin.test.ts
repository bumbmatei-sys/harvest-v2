import { expect, it } from "vitest";
import { parsePin } from "../../src/lib/map-pin";
import { locationInput } from "../../src/lib/ministry-profile";
import { blankLocation, saveBody, toDraft } from "../../src/lib/ministry-page";

it("reads typed coordinates and refuses anything off the globe or unfinished", () => {
  expect(parsePin(" 53,23 ", "-0.5")).toEqual({ latitude: 53.23, longitude: -0.5 });
  expect(parsePin("-90", "180")).toEqual({ latitude: -90, longitude: 180 });
  for (const [lat, lng] of [["", ""], ["1", ""], ["91", "0"], ["0", "-181"], ["1e3", "0"], ["north", "0"], ["1.", "0"]]) expect(parsePin(lat, lng)).toBeNull();
});

it("sends coordinates for the owner only", () => {
  const draft = toDraft({ version: 1, published: false, fields: {}, settings: {}, locations: [] });
  draft.locations = [{ ...blankLocation(true), name: "Chapel", address1: "1 Road", city: "Town", country: "GB", latitude: 1, longitude: 2 }];
  expect(saveBody(draft, 1).locations[0]).toMatchObject({ latitude: 1, longitude: 2 });
  const others = saveBody(draft, 1, draft).locations[0];
  expect(others).not.toHaveProperty("latitude");
  expect(others).not.toHaveProperty("longitude");
  expect(locationInput.safeParse(others).success).toBe(true);
});
