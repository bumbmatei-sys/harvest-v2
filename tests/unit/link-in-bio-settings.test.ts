import { describe, expect, it } from "vitest";
import { followSettings, liveSettings, pictureMissing, type BioSettingsIdentity } from "@/lib/link-in-bio-settings";
import { emptyBioDefinition } from "@/lib/link-in-bio";

const settings: BioSettingsIdentity = { name: "Settings Name", bio: "One line.", socials: [], logo: null, cover: null, hasLogo: true };

describe("the header that follows Settings", () => {
  it("asks for a picture only when neither the page nor Settings has one, also where the file may not be read", () => {
    expect(pictureMissing(null, settings)).toBe(false);
    expect(pictureMissing(null, { ...settings, hasLogo: false })).toBe(true);
    expect(pictureMissing("file", { ...settings, hasLogo: false })).toBe(false);
  });
  it("shows nothing from Settings while visitors get nothing", () => {
    expect(liveSettings(settings, true)).toBe(settings);
    expect(liveSettings(settings, false)).toEqual({ name: null, bio: null, socials: [], logo: null, cover: null, hasLogo: false });
  });
  it("keeps a value equal to Settings empty", () => {
    expect(followSettings({ ...emptyBioDefinition("Settings Name"), bio: "My own" }, settings)).toMatchObject({ name: "", bio: "My own" });
  });
});
