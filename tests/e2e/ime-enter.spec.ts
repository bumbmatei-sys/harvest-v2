import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Typing Chinese or Japanese: the Enter that picks a character must not save the title or add the item; the next, ordinary Enter does.
test("Enter while picking a character does not save a title field; the next Enter does", async ({ page }) => {
  test.setTimeout(240_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const contact = (await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers: { origin }, data: { name: "Ana Pop" } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/contacts/${contact}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("button", { name: /Ana Pop/ }).first().click();
  const field = page.locator("main input:focus");
  await field.fill("王小明");
  let saves = 0;
  page.on("request", (request) => { if (request.method() === "PATCH" && request.url().includes(`/contacts/${contact}`)) saves++; });
  await field.dispatchEvent("keydown", { key: "Enter", isComposing: true, bubbles: true });
  await field.dispatchEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true });
  await page.waitForTimeout(500);
  expect(saves).toBe(0);
  await expect(field).toBeFocused();
  await field.press("Enter");
  await expect.poll(() => saves).toBe(1);
});
