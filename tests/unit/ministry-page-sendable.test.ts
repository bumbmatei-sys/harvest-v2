import { describe, expect, it } from "vitest";
import { blankLocation, fromLocation, locationIssues, pageIssues, toDraft, type MinistryPageRead } from "@/lib/ministry-page";
import { holdBackLocations } from "@/lib/ministry-page-sendable";

const stored = { id: "0b8a1f3e-5a53-4a44-9b35-2d1a3f0d7e11", name: "Main campus", address1: "1 Church Street", address2: null, city: "Cluj-Napoca", region: null, postalCode: null, country: "Romania",
  serviceTimes: [], primary: true, visibility: "public" as const, mapsHref: "" };
const read = { locations: [stored] } as unknown as MinistryPageRead;

describe("holdBackLocations", () => {
  it("leaves an unfinished new location out and keeps the primary on a stored one", () => {
    const sent = holdBackLocations([{ ...fromLocation(stored), primary: false }, blankLocation(true)], read);
    expect(sent.map((location) => [location.name, location.primary])).toEqual([["Main campus", true]]);
  });
  it("keeps the stored words of an unfinished stored location, with who can see it as on screen", () => {
    const sent = holdBackLocations([{ ...fromLocation(stored), city: "", visibility: "staff" }], read);
    expect(sent.map((location) => [location.city, location.visibility])).toEqual([["Cluj-Napoca", "staff"]]);
  });
  it("does not bring a removed public location back because another is unfinished", () => {
    expect(holdBackLocations([blankLocation(true)], read)).toEqual([]);
  });
});

describe("a service being edited", () => {
  const service = { day: 7, time: "10:00", name: "Sunday service" };
  const withService = { ...stored, services: [service] };
  const page = { version: 1, published: false, fields: {}, settings: {}, locations: [{ ...withService, mapsHref: "" }] } as unknown as MinistryPageRead;
  it("keeps the stored service while its name is cleared", () => {
    const draft = fromLocation({ ...withService, mapsHref: "" });
    const cleared = { ...draft, services: [{ ...draft.services[0], name: "" }] };
    expect(locationIssues(cleared).services).toBe("required");
    expect(holdBackLocations([cleared], page)[0].services.map((row) => row.name)).toEqual(["Sunday service"]);
    expect(pageIssues({ ...toDraft(page), locations: [cleared] }, 1).map((issue) => issue.at)).toContain("locations");
  });
  it("sends the removal of a service", () => {
    const draft = fromLocation({ ...withService, mapsHref: "" });
    expect(holdBackLocations([{ ...draft, services: [] }], page)[0].services).toEqual([]);
  });
});
