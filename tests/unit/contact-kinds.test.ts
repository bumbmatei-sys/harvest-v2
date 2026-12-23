import { describe, expect, it } from "vitest";
import { bulkKindsInput, kindsField, parseKinds } from "../../src/lib/contact-kinds";
import { parsePersonRow, suggestMapping } from "../../src/lib/crm-import";

describe("kind of person", () => {
  it("is a set kept in one order", () => {
    expect(kindsField.parse(["donor", "member", "donor"])).toEqual(["member", "donor"]);
    expect(kindsField.safeParse(["elder"]).success).toBe(false);
    expect(bulkKindsInput.safeParse({ ids: [], add: ["member"] }).success).toBe(false);
  });
  it("reads a spreadsheet cell, and refuses a word that is not a kind", () => {
    expect(parseKinds(" Donor ; member|Visitor, ")).toEqual(["member", "visitor", "donor"]);
    expect(parseKinds("")).toEqual([]);
    expect(parseKinds("Member, Elder")).toBeNull();
    expect(suggestMapping("person", ["Name", "Kind of person"])).toEqual(["name", "kinds"]);
    expect(parsePersonRow(["Synthetic", "Elder"], ["name", "kinds"])).toMatchObject({ ok: false, error: "invalid_kind" });
  });
});
