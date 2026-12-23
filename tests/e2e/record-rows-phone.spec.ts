import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Long names, roles and emails on the organization, person and deal screens at phone widths: no row is drawn over another and nothing scrolls sideways.
// Synthetic records only. Screenshots go to R4_SHOTS (default audit-shots/), never committed.
const dir = process.env.R4_SHOTS ?? "audit-shots";
const long = "Alexandria Wilhelmina Montgomery-Featherstonehaugh of the Northern Valley";

/** Every list row holds its own text, and no row starts before the one above ends. */
async function rowsDoNotOverlap(page: Page, name: string) {
  const faults = await page.locator("main ul, main [role=list]").evaluateAll((lists) => lists.flatMap((list) => {
    const rows = [...list.children].filter((row) => (row as HTMLElement).getClientRects().length);
    return rows.flatMap((row, index) => {
      const box = row.getBoundingClientRect(), next = rows[index + 1]?.getBoundingClientRect(), found: string[] = [];
      if (row.scrollHeight > row.clientHeight + 1 && getComputedStyle(row).overflowY === "visible" && row.clientHeight > 0) found.push(`spills: ${row.textContent}`);
      if (next && next.top < box.bottom - 1 && next.left < box.right - 1 && next.right > box.left + 1) found.push(`overlaps the next: ${row.textContent}`);
      return found;
    });
  }));
  expect.soft(faults, name).toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} sideways scroll`).toBe(true);
}

test("organization, person and deal screens keep long rows apart on phones", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const post = async (path: string, data: unknown, method: "post" | "patch" = "post") => {
    const response = await page.request[method](`${api}${path}`, { headers: { origin }, data });
    expect(response.ok(), `${path} ${await response.text()}`).toBe(true);
    return (await response.json()) as { id: string };
  };
  const company = (await post("/companies", { name: `${long} Foundation` })).id;
  const people: string[] = [];
  for (const [index, name] of [long, `${long} the Second`, "Bo Li"].entries()) {
    const person = (await post("/contacts", { name, email: `alexandria.wilhelmina.montgomery-featherstonehaugh.${index}@northern-valley-community.example` })).id;
    people.push(person);
    await post(`/contacts/${person}/companies`, { companyId: company });
    await post(`/contacts/${person}/companies/${company}`, { title: "Regional coordinator for volunteer hospitality and welcome teams" }, "patch");
  }
  const deal = (await post("/crm/deals", { name: `${long} building pledge`, companyId: company })).id;
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [name, path] of [["organization", `companies/${company}`], ["person", `people/${people[0]}`], ["deal", `deals/${deal}`]] as const) {
      await page.goto(`/workspaces/${tenant}/crm/${path}`);
      await expect(page.locator("main")).toContainText(name === "deal" ? "building pledge" : "Alexandria");
      await rowsDoNotOverlap(page, `${name} ${width}`);
      // A linked organization's long name ends in an ellipsis instead of being cut mid-letter.
      if (name === "deal") {
        const linked = page.locator(`main a[href$="/crm/companies/${company}"] span.truncate`).filter({ hasText: long }).filter({ visible: true });
        await expect(linked).toHaveCSS("text-overflow", "ellipsis");
        expect(await linked.evaluate((node) => [getComputedStyle(node).display, node.scrollWidth > node.clientWidth])).toEqual(["block", true]);
      }
      for (const mode of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
        await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
        // The header has settled: its record chip in every mode, and on a person the ••• that holds Merge (an organization has no such actions).
        await expect(page.locator("header").getByText(name === "organization" ? "Organization" : name === "person" ? "Person" : "Journey card", { exact: true }).filter({ visible: true })).toBeVisible();
        if (name === "person") await expect(page.locator("header [data-record-more]")).toBeVisible();
        await page.screenshot({ path: `${dir}/long-${name}-${width}-${mode}.png`, fullPage: true });
      }
    }
  }
  // The person screen: the email keeps to one line under its label, and Merge sits in the header's ••• instead of the page.
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(`/workspaces/${tenant}/crm/people/${people[0]}`);
  await expect(page.locator('main a[href^="mailto:"] span').filter({ hasText: "@northern-valley" })).toHaveCSS("text-overflow", "ellipsis");
  expect((await page.locator('main a[href^="mailto:"]').filter({ hasText: "@northern-valley" }).boundingBox())!.width).toBeGreaterThan(150);
  await expect(page.locator("main").getByRole("button", { name: "Merge…" })).toBeHidden();
  await page.locator("[data-record-more]").click();
  await page.getByRole("menuitem", { name: "Merge…" }).click();
  await expect(page.getByRole("dialog")).toContainText("Merge");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/crm/companies/${company}`);
  const rows = page.locator("main [data-phone-rows] > li");
  await expect(rows).toHaveCount(3);
  for (const box of await rows.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
});
