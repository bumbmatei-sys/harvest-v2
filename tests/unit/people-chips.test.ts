import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { firstTag, followUpFilter, isChipFilter, kindFilter, peopleChips, personCaption, personTags, starredFilter, tagFilter } from "../../src/lib/people-chips";
import { builtinFields } from "../../src/lib/crm-fields";
import { rankTags } from "../../src/server/crm-stars";

// Founder decisions, 4 Dec 2026: People rows read "role · organization", the chips are All / most used tags / Starred.
const tags = [{ field: "cf_tags", value: "partner", label: "Partner" }, { field: "cf_tags", value: "volunteer", label: "Volunteer" }];
const labels = { all: "All", starred: "Starred" };
const empty = { filters: [], sources: [] };

describe("people chips", () => {
  it("reads All, the tags, then Starred, with All active on an unfiltered list", () => {
    const chips = peopleChips(tags, empty, labels);
    expect(chips.map((chip) => chip.label)).toEqual(["All", "Partner", "Volunteer", "Starred"]);
    expect(chips.map((chip) => chip.active)).toEqual([true, false, false, false]);
    expect(chips[1].filter).toEqual({ field: "cf_tags", op: "any_of", value: ["partner"] });
    expect(chips[3].filter).toEqual(starredFilter);
  });

  it("marks a chip active only when the list holds exactly its one filter", () => {
    expect(peopleChips(tags, { filters: [starredFilter], sources: [] }, labels).map((chip) => chip.active)).toEqual([false, false, false, true]);
    expect(peopleChips(tags, { filters: [tagFilter(tags[1])], sources: [] }, labels).map((chip) => chip.active)).toEqual([false, false, true, false]);
    // A second condition or a source rule means none of the presets is showing.
    expect(peopleChips(tags, { filters: [starredFilter, tagFilter(tags[0])], sources: [] }, labels).some((chip) => chip.active)).toBe(false);
    expect(peopleChips(tags, { filters: [starredFilter], sources: [{ kind: "qr", mode: "include", ref: "x" }] as never }, labels).some((chip) => chip.active)).toBe(false);
  });

  it("adds Follow-ups after the tags only when asked, as a one-filter preset", () => {
    const chips = peopleChips(tags, { filters: [followUpFilter], sources: [] }, { ...labels, followUps: "Follow-ups" });
    expect(chips.map((chip) => chip.label)).toEqual(["All", "Partner", "Volunteer", "Follow-ups", "Starred"]);
    expect(chips.map((chip) => chip.active)).toEqual([false, false, false, true, false]);
    expect(peopleChips(tags, empty, labels).some((chip) => chip.kind === "followUp")).toBe(false);
    expect(isChipFilter(followUpFilter, tags)).toBe(true);
    expect(builtinFields.person.find((field) => field.key === "follow_up")?.type).toBe("boolean");
  });

  it("shows only All and Starred when the ministry has no tags", () => {
    expect(peopleChips([], empty, labels).map((chip) => chip.kind)).toEqual(["all", "starred"]);
  });

  it("recognises the chip presets among the active filters", () => {
    expect(isChipFilter(starredFilter, tags)).toBe(true);
    expect(isChipFilter(tagFilter(tags[0]), tags)).toBe(true);
    expect(isChipFilter({ field: "marketing", op: "is", value: "granted" }, tags)).toBe(false);
    expect(isChipFilter({ field: "cf_tags", op: "any_of", value: ["partner", "volunteer"] }, tags)).toBe(false);
  });

  it("offers Starred as a built-in boolean person field", () => {
    expect(builtinFields.person.find((field) => field.key === "starred")).toMatchObject({ type: "boolean", builtin: true });
  });
});

describe("people row caption", () => {
  it("joins role and organization", () => {
    expect(personCaption("Partner", "Hope Church")).toBe("Partner · Hope Church");
    expect(personCaption(null, "Hope Church")).toBe("Hope Church");
    expect(personCaption("Volunteer", undefined)).toBe("Volunteer");
    expect(personCaption(null, " ")).toBeNull();
  });

  it("takes the first option of the first live tag field", () => {
    const fields = [
      { key: "archived", type: "select" as const, options: [{ value: "x", label: "Old" }], archivedAt: new Date() },
      { key: "notes", type: "text" as const, options: [], archivedAt: null },
      { key: "tags", type: "multi_select" as const, options: [{ value: "partner", label: "Partner" }, { value: "leader", label: "Leader" }], archivedAt: null },
    ];
    expect(firstTag(fields, { archived: "x", notes: "Partner", tags: ["leader", "partner"] })).toBe("Partner");
    expect(firstTag(fields, { tags: ["leader"] })).toBe("Leader");
    expect(firstTag(fields, { tags: [] })).toBeNull();
    expect(firstTag(fields, {})).toBeNull();
    // The People tags column (17 Dec 2026): every live tag in field and option order, archived and non-tag fields left out.
    expect(personTags(fields, { archived: "x", notes: "Partner", tags: ["leader", "partner"] })).toEqual(["Partner", "Leader"]);
    expect(personTags(fields, {})).toEqual([]);
  });
});

describe("most used tags", () => {
  const fields = [
    { id: "f1", key: "relationship", options: [{ value: "partner", label: "Partner" }, { value: "volunteer", label: "Volunteer" }, { value: "leader", label: "Leader" }] },
    { id: "f2", key: "team", options: [{ value: "music", label: "Music" }] },
  ];
  it("ranks by use, then field position, then option order, and drops unknown options", () => {
    const ranked = rankTags(fields as never, [
      { fieldId: "f2", value: "music", count: 4 }, { fieldId: "f1", value: "leader", count: 4 }, { fieldId: "f1", value: "partner", count: 9 },
      { fieldId: "f1", value: "gone", count: 50 }, { fieldId: "f9", value: "partner", count: 50 }, { fieldId: "f1", value: "volunteer", count: 0 },
    ], 3);
    expect(ranked.map((tag) => [tag.label, tag.count])).toEqual([["Partner", 9], ["Leader", 4], ["Music", 4]]);
    expect(ranked[0].field).toMatch(/relationship$/);
  });
  it("keeps two by default", () => {
    expect(rankTags(fields as never, [{ fieldId: "f1", value: "partner", count: 1 }, { fieldId: "f1", value: "volunteer", count: 2 }, { fieldId: "f2", value: "music", count: 3 }])).toHaveLength(2);
  });
  it("adds Members, Visitors and Donors after the tags when the page asks for them", () => {
    const chips = peopleChips([], { filters: [kindFilter("donor")], sources: [] }, { ...labels, kinds: { member: "Members", visitor: "Visitors", donor: "Donors" } });
    expect(chips.map((chip) => chip.label).slice(1, 4)).toEqual(["Members", "Visitors", "Donors"]);
    expect(chips.map((chip) => chip.active)).toEqual([false, false, false, true, false]);
    expect(isChipFilter(kindFilter("member"), [])).toBe(true);
  });
});
