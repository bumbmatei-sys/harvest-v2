import { expect, test } from "@playwright/test";

// Free plan (0419): a closed way in says so before anyone types. The server's answer is stubbed here; the server's own refusal is an integration test.
for (const [name, path, width] of [["form", "/f/closed-form", 390], ["sign-up page", "/subscribe/closed-form", 1440]] as const) {
  test(`a closed ${name} says so and asks for nothing`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.route("**/api/f/closed-form", (route) => route.fulfill({ status: 404, json: { error: "closed" } }));
    await page.goto(path);
    await expect(page.getByText("This form is closed for now")).toBeVisible();
    await expect(page.getByRole("textbox")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  });
}
