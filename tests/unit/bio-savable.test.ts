import { describe, expect, it } from "vitest";
import { bioDefinitionSchema, emptyBioDefinition, savableDefinition, type BioBlock } from "../../src/lib/link-in-bio";

const link = (url: string): BioBlock => ({ type: "link", id: "aaaaaaaa", hidden: false, tab: "home", label: "News", url, icon: null });
const text: BioBlock = { type: "text", id: "bbbbbbbb", hidden: false, tab: "home", title: "", body: "Hello" };

describe("the part of a draft that can be saved", () => {
  it("leaves a new bad block out and keeps the rest", () => {
    const current = { ...emptyBioDefinition("A"), blocks: [link("not a link"), text] };
    const sent = savableDefinition(current, emptyBioDefinition("A"));
    expect(sent.blocks).toEqual([text]);
    expect(bioDefinitionSchema.safeParse(sent).success).toBe(true);
  });
  it("sends a block that went bad as it was last saved", () => {
    const saved = { ...emptyBioDefinition("A"), blocks: [link("https://example.org/")] };
    expect(savableDefinition({ ...saved, blocks: [link("nope")] }, saved).blocks).toEqual(saved.blocks);
  });
  it("is the draft itself when all is right", () => {
    const current = { ...emptyBioDefinition("A"), blocks: [link("https://example.org/"), text] };
    expect(savableDefinition(current, emptyBioDefinition("A"))).toBe(current);
  });
});
