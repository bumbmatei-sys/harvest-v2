import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { LIMIT_SETTINGS, missingSettings } from "../../scripts/check-worker-settings.mjs";

it("names the settings the Worker lacks and nothing else", () => {
  expect(missingSettings(JSON.stringify([{ name: "A", type: "secret_text" }, { name: "OTHER", type: "secret_text" }]), ["A", "B"])).toEqual(["B"]);
});

it("lists every limit setting the switches page describes, and both deploys run it", () => {
  const page = readFileSync("docs/setup/switches.md", "utf8");
  for (const name of LIMIT_SETTINGS) expect(page).toContain(`\`${name}\``);
  for (const workflow of ["cf-staging", "cf-production"]) expect(readFileSync(`.github/workflows/${workflow}.yml`, "utf8")).toContain("check-worker-settings.mjs");
});
