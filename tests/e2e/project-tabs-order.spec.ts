import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { pageTools } from "../../src/lib/campaign-wizard";

// The project tab always ends up equal to the address, also when the address comes back to its earlier value before the screen has seen the value in
// between (a tap, then a quick Back): the tap writes ?tab=team, and ?tab=budget is pushed again in the same turn.
test.use({ reducedMotion: "reduce" });

test("project tabs follow the address when it changes back before the screen sees the tap", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenantId = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Synthetic Grace Church" } })).json()).tenantId as string;
  const drafts = `/api/workspaces/${tenantId}/campaigns/drafts`;
  const draft = await (await page.request.post(drafts, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { type: "local_outreach" } })).json();
  const step = async (version: number, name: string, data: unknown) => (await (await page.request.patch(`${drafts}/${draft.id}`, { headers: { origin }, data: { version, step: name, data } })).json()).version as number;
  let version = await step(draft.version, "basics", { name: "Synthetic Spring Outreach", description: "A shared plan.", mission: null });
  version = await step(version, "place", { country: "Chile", cityRegion: "Santiago", startDate: "2027-05-01", endDate: "2027-05-02", timeZone: "America/Santiago", structure: "single" });
  version = await step(version, "leaders", { departments: ["prayer_intercession"] });
  // Every tool with a place on the screen, so all four tabs show.
  version = await step(version, "tools", { modules: [...pageTools] });
  const finished = await page.request.post(`${drafts}/${draft.id}/finish`, { headers: { origin }, data: { version } });
  expect(finished.status(), await finished.text()).toBe(200);
  const url = `/workspaces/${tenantId}/campaigns/${(await finished.json()).campaignId}`;

  await page.goto(`${url}?tab=budget`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "Project sections" }), tab = (name: string) => tabs.getByRole("tab", { name, exact: true });
  await expect(tab("Budget")).toHaveAttribute("aria-selected", "true");
  for (let round = 0; round < 3; round++) {
    await tab("Team").evaluate((node) => {
      node.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      window.history.pushState(null, "", `${location.pathname}?tab=budget`);
    });
    await expect(page).toHaveURL(/tab=budget/);
    await expect(tab("Budget")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: "Budget" })).toBeVisible();
  }
  // A plain tap still answers at once and names itself in the address.
  await tab("Team").click();
  await expect(tab("Team")).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/tab=team/);
});
