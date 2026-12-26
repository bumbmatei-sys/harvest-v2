import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The shared document as drawn: the ministry, "Shared with you", the title and date, checks that cannot be changed, "Pages" and "Save as PDF".
// Public links are off on the ordinary test server (docs-phone-editor checks that), so this runs with HARVEST_DOCS_PUBLIC=synthetic only. Synthetic data.
test.skip(process.env.HARVEST_DOCS_PUBLIC !== "synthetic", "needs a server with public document links on");
const expect = baseExpect.configure({ timeout: 30_000 });
const shots = process.env.SHARED_DOC_SHOTS ?? "test-results/shared-doc-shots";
const headers = { origin };
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (text: string) => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const check = (checked: boolean, text: string) => ({ type: "taskItem", attrs: { checked }, content: [para(text)] });

test("a shared document on phone and computer, light and dark", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await mkdir(shots, { recursive: true });
  await signIn(page, `shared-doc-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = await (await page.request.post(api, { headers, data: { title: "Welcome team, how we do it" } })).json() as { id: string };
  const listed = await (await page.request.get(`${api}/${doc.id}`)).json() as { pages: { id: string }[] };
  const stored = await (await page.request.get(`${api}/${doc.id}/pages/${listed.pages[0].id}`)).json() as { id: string; version: number };
  const content = { type: "doc", content: [heading("Before the service"), para("Be at the door at 9:30. Two people outside, one at the coffee table."),
    heading("When someone is new"), para("Ask for their name and use it. Walk with them, don't point."),
    { type: "taskList", content: [check(true, "Name tags are on the table"), check(true, "Children's room is open"), check(false, "Welcome cards and pens")] }] };
  const saved = await page.request.patch(`${api}/${doc.id}/pages/${listed.pages[0].id}`, { headers, data: { version: stored.version, title: "Welcome team, how we do it", content } });
  expect(saved.status(), await saved.text()).toBeLessThan(300);
  const link = await (await page.request.post(`${api}/${doc.id}/public-link`, { headers, data: { enabled: true, approved: true } })).json() as { token: string };

  const visitor = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await visitor.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await visitor.setViewportSize({ width, height });
    await visitor.goto(`/shared-docs/${link.token}`);
    await expect(visitor.getByText("Shared with you")).toBeVisible();
    await expect(visitor.getByText("Grace Church")).toBeVisible();
    await expect(visitor.getByRole("img", { name: "Done", exact: true })).toHaveCount(2);
    await expect(visitor.getByRole("checkbox")).toHaveCount(0);
    // One page: no "Pages".
    await expect(visitor.getByRole("button", { name: "Pages" })).toHaveCount(0);
    await expect(visitor.getByRole("button", { name: "Save as PDF" })).toBeVisible();
    await settleForAxe(visitor);
    expect((await new AxeBuilder({ page: visitor }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    if (width === 390) expect(await smallTouchTargets(visitor, { scope: "body" })).toEqual([]);
    await visitor.screenshot({ path: `${shots}/shared-${width}-${scheme}.png` });
  }
});
