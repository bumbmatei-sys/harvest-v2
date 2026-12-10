import { describe, expect, it } from "vitest";
import { churchPlace, counterpartId, directoryState, groupChurchLinks, linkRole, type ChurchLink } from "../../src/lib/church-network-ui";

const me = "00000000-0000-4000-8000-000000000001", a = "00000000-0000-4000-8000-00000000000a", b = "00000000-0000-4000-8000-00000000000b", c = "00000000-0000-4000-8000-00000000000c";
const link = (id: string, parentId: string, childId: string, status: ChurchLink["status"]): ChurchLink => ({ id, parentId, childId, status, counterpartName: null });
const links = [link("in", a, me, "pending"), link("out", me, b, "pending"), link("parent", me, c, "linked"), link("child", a, me, "linked")];

describe("church network grouping", () => {
  it("names each link by who asked and who may read the count", () => {
    expect(links.map((item) => linkRole(item, me))).toEqual(["incoming", "outgoing", "parent", "child"]);
  });
  it("groups requests to answer, requests sent, every active link, and the links whose count this ministry reads", () => {
    const grouped = groupChurchLinks(links, me);
    expect(grouped.incoming.map((item) => item.id)).toEqual(["in"]);
    expect(grouped.outgoing.map((item) => item.id)).toEqual(["out"]);
    expect(grouped.linked.map((item) => item.id)).toEqual(["parent", "child"]);
    expect(grouped.parentLinks.map((item) => item.id)).toEqual(["parent"]);
  });
  it("finds the other ministry of a link", () => {
    expect(counterpartId(links[0], me)).toBe(a);
    expect(counterpartId(links[1], me)).toBe(b);
  });
});

describe("directory choices", () => {
  it("leaves out this ministry and marks churches already linked or asked", () => {
    expect(directoryState(me, links, me)).toBe("self");
    expect(directoryState(c, links, me)).toBe("linked");
    expect(directoryState(b, links, me)).toBe("pending");
    expect(directoryState("00000000-0000-4000-8000-0000000000ff", links, me)).toBeNull();
  });
  it("shows the first public place", () => {
    const church = (locations: { city: string; region: string | null; country: string }[]) => ({ ministryId: a, name: "Grace", locations: locations.map((place) => ({ name: "Main", ...place })) });
    expect(churchPlace(church([{ city: "Lincoln", region: "Midlands", country: "GB" }]))).toBe("Lincoln, Midlands");
    expect(churchPlace(church([{ city: "Lincoln", region: null, country: "GB" }]))).toBe("Lincoln, GB");
    expect(churchPlace(church([]))).toBeNull();
  });
});
