import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { startMinistry } from "./helpers/ministry";

test.use({ viewport: { width: 1280, height: 900 } });

const api = async (page: Page, method: "get" | "post", path: string, data?: unknown) =>
  (await page.request[method](path, { headers: { origin }, data })).json();

test("a failed closing move keeps the typed reason; the dialog closes once the move works", async ({ page }) => {
  await signIn(page);
  await startMinistry(page, "Harvest closing reason ministry");
  const [ministry] = await api(page, "get", "/api/workspaces") as { tenantId: string }[];
  const root = `/workspaces/${ministry!.tenantId}`;
  const company = await api(page, "post", `/api${root}/companies`, { name: "Synthetic Hope Chapel" }) as { id: string };
  const [pipeline] = await api(page, "get", `/api${root}/crm/pipelines`) as { stages: { id: string; kind: string }[] }[];
  const deal = await api(page, "post", `/api${root}/crm/deals`, { name: "Synthetic hall rental", companyId: company.id, stageId: pipeline!.stages[0]!.id }) as { id: string };

  await page.goto(`${root}/crm/deals/${deal.id}`);
  let fail = true;
  await page.route(`**/crm/deals/${deal.id}/move`, (route) => fail ? route.fulfill({ status: 500, json: { error: "SERVER_ERROR" } }) : route.fallback());
  const stage = page.locator("#deal-stage-select");
  await stage.selectOption(pipeline!.stages.find((item) => item.kind === "lost")!.id);
  const dialog = page.getByRole("dialog");
  const reason = dialog.locator("#deal-close-reason");
  await reason.fill("They chose another hall");
  await dialog.locator("form button:not([type=button])").click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(reason).toHaveValue("They chose another hall");

  fail = false;
  await dialog.locator("form button:not([type=button])").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("They chose another hall")).toBeVisible();
});
