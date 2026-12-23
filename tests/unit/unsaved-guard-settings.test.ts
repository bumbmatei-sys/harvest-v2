import { expect, it } from "vitest";
import { onlySettingsDiffers } from "@/hooks/use-unsaved-changes-guard";

// The Settings pop-up over an editor changes only `?settings=`: the unsaved-changes guard must let it open and close, and nothing else.
const page = "https://app.example.invalid/workspaces/t/link-in-bio?step=details";
it("lets the pop-up open and close over the same page, and still guards every real move", () => {
  expect(onlySettingsDiffers(page, `${page}&settings=ministry`)).toBe(true);
  expect(onlySettingsDiffers(`${page}&settings=ministry`, page)).toBe(true);
  expect(onlySettingsDiffers(page, `${page.replace("link-in-bio", "home")}&settings=ministry`)).toBe(false);
  expect(onlySettingsDiffers(page, "https://app.example.invalid/workspaces/t/link-in-bio?step=design&settings=ministry")).toBe(false);
  expect(onlySettingsDiffers(page, page)).toBe(false);
});
