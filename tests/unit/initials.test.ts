import { expect, it } from "vitest";
import { firstCharacter, initials } from "../../src/lib/initials";
import { phoneField } from "../../src/lib/contact-input";

it("takes whole characters: emoji with modifiers, letters with marks, other scripts", () => {
  expect(initials("🌻 Amara Okafor")).toBe("🌻A");
  expect(firstCharacter("👩🏽‍🌾 Ana")).toBe("👩🏽‍🌾");
  expect(initials("e\u0301milie Šárka")).toBe("E\u0301Š");
  expect(initials("ሰላም ተስፋዬ")).toBe("ሰተ");
  expect(initials("王小明")).toBe("王");
  expect(initials("  ", 2, "?")).toBe("?");
  // Nothing is ever half a character, which the server and the browser would write differently.
  for (const name of ["🌻 Amara", "👩🏽‍🌾", "𝔄lbert 𝔅ob"]) expect(initials(name).isWellFormed()).toBe(true);
});

it("reads a phone number starting 00 as +", () => {
  expect(phoneField.parse("0040 721 234 567")).toBe("+40721234567");
  expect(phoneField.safeParse("0721 234 567").success).toBe(false);
});
