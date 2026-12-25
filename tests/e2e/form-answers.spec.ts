import { mkdir, readFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// A form's answers (missing screens: answers, answer): the list with search, This week and export, one answer, its person and Follow up.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const evidence = "audit-shots/form-answers";

/** Both widths, both themes: axe clean, nothing wider than the screen, targets large enough, and the picture. */
async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // Read the page again, so it is drawn in the theme it is pictured in.
    await page.reload();
    await expect(page.locator("[data-hydrated=true]")).toBeVisible();
    await page.setViewportSize({ width, height });
    // The theme follows the browser's setting a moment later; the picture waits for it.
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390) expect(await page.locator("[data-form-answers], [data-form-answer]").locator("a:visible, button:visible, input:visible").evaluateAll((all) => all.filter((item) => item.getBoundingClientRect().height < 44).map((item) => item.outerHTML.slice(0, 120)))).toEqual([]);
    await page.screenshot({ path: `${evidence}/${name}-${width}-${scheme}.png`, fullPage: width === 390 });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
}

test("answers to a hosted form: list, search, export, one answer and Follow up", async ({ page }) => {
  test.setTimeout(300000);
  const slug = `answers-${Date.now().toString(36)}`;
  await mkdir(evidence, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/crm/forms`;
  const { id } = await (await page.request.post(api, { headers: { origin }, data: { template: null, destination: { type: "people" } } })).json() as { id: string };
  const { definition } = await (await page.request.get(`${api}/${id}`)).json() as { definition: { revision: number; title: string; blocks: { id: string; type: string }[]; settings: Record<string, unknown> } };
  definition.title = "Visitor form";
  definition.settings.spamCheck = false;
  definition.blocks.unshift(
    { id: "fullname", type: "short", label: "Name", required: true, mapTo: "name" } as never,
    { id: "email000", type: "email", label: "Email", required: false, mapTo: "email" } as never,
    { id: "help0000", type: "short", label: "How can we help?", required: false } as never,
    { id: "more0000", type: "long", label: "Anything else?", required: false } as never);
  const consent = definition.blocks.find((block) => block.type === "consent")!;
  expect((await page.request.put(`${api}/${id}`, { headers: { origin }, data: { definition, revision: definition.revision } })).status()).toBe(200);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/crm/forms/${id}/answers`);
  await expect(page.getByText("No answers yet")).toBeVisible();

  await page.goto(`/workspaces/${tenant}/crm/forms/${id}`);
  const published = await page.request.post(`${api}/${id}/publication`, { headers: { origin }, data: { action: "publish", slug, revision: definition.revision + 1 } });
  expect(published.status(), await published.text()).toBeLessThan(300);
  for (const [name, help, more] of [["Maria Ochoa", "I would like a visit", "Mornings are best. I live near the park and don’t drive."], ["James Turner", "New in town, two children", ""], ["Lena Koch", "Interested in the choir", ""]] as const) {
    let proof = "";
    await expect(async () => {
      const form = await page.request.get(`/api/f/${slug}`);
      expect(form.status()).toBe(200);
      proof = (await form.json() as { proof: string }).proof;
    }).toPass({ timeout: 30000 });
    const sent = await page.request.post(`/api/f/${slug}/submit`, { headers: { origin }, data: { proof, answers: { fullname: name, email000: `${name.split(" ")[0]!.toLowerCase()}@example.test`, help0000: help, more0000: more, [consent.id]: "yes" } } });
    expect(sent.status(), await sent.text()).toBeLessThan(300);
  }

  // The way in from the form itself, on a phone: the ••• menu.
  await page.reload();
  await page.locator("[data-form-more]").click();
  await page.locator("[data-form-answers-link]").click();
  await expect(page).toHaveURL(new RegExp(`/crm/forms/${id}/answers$`));
  const list = page.locator("[data-form-answers][data-phone-fullscreen]");
  await expect(list.locator("[data-answer-row]")).toHaveCount(3);
  await expect(list).toContainText("3 answers");
  await expect(list.locator("[data-answer-row]").first()).toContainText("Lena Koch");
  await expect(list.locator("[data-answer-row]").first()).toContainText("Interested in the choir");
  await expect(list).not.toContainText("New,");
  await look(page, "answers");

  await page.getByRole("searchbox", { name: "Search answers" }).fill("visit");
  await expect(list.locator("[data-answer-row]")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search answers" }).fill("nobody");
  await expect(list).toContainText("No answers match");
  await page.getByRole("searchbox", { name: "Search answers" }).fill("");
  // A text longer than the page keeps (151 characters, past the field's own limit, a space at the hundredth) searches once and settles.
  let reads = 0;
  const count = (request: { url(): string; headers(): Record<string, string> }) => { if (request.headers()["rsc"] && request.url().includes("q=aaaa")) reads += 1; };
  page.on("request", count);
  await page.getByRole("searchbox", { name: "Search answers" }).evaluate((input: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, `${"a".repeat(99)} ${"b".repeat(51)}`);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(page).toHaveURL(new RegExp("q=a{99}(&|$)"), { timeout: 30_000 });
  await page.waitForTimeout(3_000);
  expect(reads).toBeLessThanOrEqual(2);
  page.off("request", count);
  await page.getByRole("searchbox", { name: "Search answers" }).fill("");
  await expect(list.locator("[data-answer-row]")).toHaveCount(3);
  await page.getByRole("button", { name: "This week" }).click();
  await expect(list.locator("[data-answer-row]")).toHaveCount(3);

  const download = page.waitForEvent("download");
  await page.locator("[data-answers-export]:visible").click();
  const file = await readFile(await (await download).path(), "utf8");
  expect(file).toContain("How can we help?");
  expect(file).toContain("Maria Ochoa");

  await list.locator("[data-answer-row]").filter({ hasText: "Maria Ochoa" }).click();
  // The first load of the page takes a while on a development server.
  await expect(page).toHaveURL(new RegExp(`/answers/[0-9a-f-]+$`), { timeout: 30000 });
  const one = page.locator("[data-form-answer]");
  await expect(one).toContainText("Mornings are best.");
  await expect(one).toContainText("In People since today");
  await expect(one).toContainText("Kept until");
  await expect(one.locator("dd").last()).toHaveText("Yes");
  await look(page, "answer");
  await one.locator("[data-answer-follow-up]").click();
  await expect(page.getByRole("dialog")).toContainText("Maria Ochoa");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await one.locator("[data-answer-person]").click();
  await expect(page).toHaveURL(/\/crm\/people\/[0-9a-f-]+/, { timeout: 30000 });
});
