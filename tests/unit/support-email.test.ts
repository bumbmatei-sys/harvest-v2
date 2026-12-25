import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deploySiteAddressVars } from "../../src/lib/site-address";
import { supportEmail } from "../../src/lib/support";

const app = "https://app.example.invalid";
const settings = (file: string) => JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;

describe("the support address", () => {
  it("is read from one setting and left out when unset or not an address", () => {
    expect(supportEmail({ SUPPORT_EMAIL: " help@example.invalid " })).toBe("help@example.invalid");
    for (const value of [undefined, "", "help", "a b@example.invalid", "help@example.invalid?subject=x", "<help@example.invalid>"]) {
      expect(supportEmail({ SUPPORT_EMAIL: value }), String(value)).toBeNull();
    }
  });

  it("reaches the deployed app from the deploy settings, and a wrong value stops the deploy", () => {
    expect(deploySiteAddressVars({ CF_SUPPORT_EMAIL: "help@example.invalid" }, "CF", app)).toEqual({ SUPPORT_EMAIL: "help@example.invalid" });
    expect(deploySiteAddressVars({ CF_SUPPORT_EMAIL: "" }, "CF", app)).toEqual({});
    expect(() => deploySiteAddressVars({ CF_SUPPORT_EMAIL: "not an address" }, "CF", app)).toThrow("SITE_ADDRESS_SETTINGS_INVALID");
  });

  it("is set for staging and production", () => {
    for (const [file, key] of [["cloudflare/staging.json", "CF07_STAGING_SUPPORT_EMAIL"], ["cloudflare/production.json", "CF08_PRODUCTION_SUPPORT_EMAIL"]]) {
      expect(supportEmail({ SUPPORT_EMAIL: settings(file)[key] as string }), file).toMatch(/^(?:support|hello)@/);
    }
  });
});
