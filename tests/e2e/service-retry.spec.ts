import { randomUUID } from "node:crypto";
import { loseAnswer, saidLost } from "./helpers/lose-answer";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Services and teams (docs/plans/done-twice.md D2): the server did it, the answer was lost, and the person presses again.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

async function church(page: Page) {
  await signIn(page, `service-retry-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const get = async <T>(path: string) => (await (await page.request.get(`${api}${path}`)).json()) as T;
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${api}${path}`, { headers: { origin }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  return { tenant, get, post };
}

test("a service, a saved order and a new team pressed again after a lost answer are each made once", async ({ page }) => {
  test.setTimeout(600_000);
  const { tenant, get } = await church(page);

  await page.goto(`/workspaces/${tenant}/services`);
  await page.waitForLoadState("networkidle");
  await loseAnswer(page, /\/services$/);
  await page.locator("[data-service-new]").locator("visible=true").click();
  const drawer = page.locator("[data-service-new-drawer]");
  await drawer.getByLabel("Name").fill("Sunday service");
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(drawer.getByRole("alert")).toHaveText(new RegExp(saidLost));
  await drawer.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/services/[0-9a-f-]+$`));
  expect((await get<{ coming: unknown[] }>("/services")).coming).toHaveLength(1);

  await page.waitForLoadState("networkidle");
  await loseAnswer(page, /\/service-orders$/);
  await page.locator("[data-service-add]").click();
  const part = page.locator("[data-service-part-drawer]");
  await part.getByRole("textbox", { name: "Title" }).fill("Opening song");
  await part.getByRole("button", { name: "Add to the service" }).click();
  await expect(part).toHaveCount(0);
  await page.getByRole("button", { name: "More" }).locator("visible=true").click();
  await page.getByRole("button", { name: "Save as a saved order" }).click();
  const order = page.getByRole("dialog").filter({ has: page.getByLabel("Name of the order") });
  await order.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText(saidLost).first()).toBeVisible();
  await order.getByRole("button", { name: "Save as a saved order" }).click();
  await expect(page.getByText("Order saved")).toBeVisible();
  expect((await get<{ orders: unknown[] }>("/services")).orders).toHaveLength(1);

  await loseAnswer(page, /\/volunteers$/);
  await page.getByRole("button", { name: "New team" }).locator("visible=true").click();
  const form = page.locator("[data-role-dialog]");
  await form.getByLabel("Name").fill("Welcome");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(saidLost).last()).toBeVisible();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  expect((await get<{ roles: unknown[] }>("/volunteers?from=2027-01-01&to=2027-01-31")).roles).toHaveLength(1);
});
