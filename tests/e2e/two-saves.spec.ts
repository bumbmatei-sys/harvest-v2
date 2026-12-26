import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Lost words: somebody (or the person's other device) saved first. The typed words stay, one line says so and offers both.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

test("my profile on two devices: an older screen keeps the other's words, and asks when both changed one field", async ({ page, context }) => {
  test.setTimeout(300_000);
  await signIn(page, `two-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const profile = async () => (await (await page.request.get("/api/account/profile")).json()) as { name: string; cityRegion: string | null };
  const save = async (data: { name: string; cityRegion: string | null }) => expect((await page.request.put("/api/account/profile", { headers, data: { ...data, locale: null } })).ok()).toBe(true);
  await save({ name: "Synthetic Ana", cityRegion: "Cluj" });
  const old = await context.newPage();
  await old.goto("/account/profile");
  const name = old.locator("#account-name"), city = old.locator("#account-city"), clash = old.locator("[data-save-clash]");
  await expect(name).toBeEnabled();
  // The other device saves a town; this screen changes only the name.
  await save({ name: "Synthetic Ana", cityRegion: "Iasi" });
  await name.fill("Synthetic Anna");
  await name.blur();
  await expect.poll(profile).toMatchObject({ name: "Synthetic Anna", cityRegion: "Iasi" });
  await expect(city).toHaveValue("Iasi");
  await expect(clash).toHaveCount(0);
  // Both change the town.
  await save({ name: "Synthetic Anna", cityRegion: "Sibiu" });
  await city.fill("Brasov");
  await city.blur();
  await expect(clash).toContainText("Changed on another device.");
  await expect(city).toHaveValue("Brasov");
  await expect(clash.locator("[data-save-clash-theirs]")).toHaveText("City (optional): Sibiu");
  await expect(old.getByText("Changes not saved", { exact: false })).toHaveCount(0);
  expect((await profile()).cityRegion).toBe("Sibiu");
  await settleForAxe(old);
  expect((await new AxeBuilder({ page: old }).include("[data-save-clash]").analyze()).violations).toEqual([]);
  await clash.getByRole("button", { name: "Keep mine" }).click();
  await expect.poll(async () => (await profile()).cityRegion).toBe("Brasov");
  await expect(clash).toHaveCount(0);
});

test("a project report: a file added while somebody else saved never brings their version under old words", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Clash Church", audience: "church" } })).json()).tenantId as string;
  const project = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "idempotency-key": randomUUID() }, data: { name: "Harvest week", type: "conference" } })).json()).id as string;
  const api = `/api/workspaces/${tenant}/campaigns/${project}/report`;
  const started = await (await page.request.post(api, { headers, data: { action: "start" } })).json() as { open: { revision: number } };
  await page.goto(`/workspaces/${tenant}/campaigns/${project}?tab=report`);
  const report = page.locator("[data-project-report]"), words = report.locator("#report-summary"), clash = report.locator("[data-save-clash]");
  // The dev server renders first and hydrates after: typing before that is lost.
  await expect(async () => { await words.fill("My words"); await expect(report.getByRole("button", { name: "Send to review" })).toBeEnabled({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  expect((await page.request.post(api, { headers, data: { action: "save", revision: started.open.revision, summary: "Their words" } })).ok()).toBe(true);
  await expect(async () => {
    const chooser = page.waitForEvent("filechooser", { timeout: 2_000 });
    await report.getByRole("button", { name: "Add a file" }).click();
    await (await chooser).setFiles({ name: "attendance.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic attendance\n") });
  }).toPass({ timeout: 90_000 });
  await expect(clash).toContainText("Someone else saved this first.", { timeout: 60_000 });
  await expect(words).toHaveValue("My words");
  await expect(clash.locator("[data-save-clash-theirs]")).toContainText("Their words");
  await expect(report.getByRole("button", { name: "Send to review" })).toBeDisabled();
  await clash.getByRole("button", { name: "Use theirs" }).click();
  await expect(words).toHaveValue("Their words");
  await expect(report.getByRole("button", { name: "Send to review" })).toBeEnabled();
});

test("my profile: the last words typed are stored when the page is left while a save is on its way", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page, `two-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Synthetic Ana", cityRegion: null, locale: null } })).ok()).toBe(true);
  await page.goto("/account/profile");
  const city = page.locator("#account-city");
  await expect(city).toBeEnabled();
  let release = () => {}, puts = 0;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/account/profile", async (route) => { if (route.request().method() === "PUT" && ++puts === 1) await held; await route.continue(); });
  await city.fill("Cluj");
  await expect.poll(() => puts).toBe(1);
  await city.fill("Cluj-Napoca, all of it");
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  const stored = async () => ((await (await page.request.get("/api/account/profile")).json()) as { cityRegion: string | null }).cityRegion;
  await expect.poll(stored).toBe("Cluj-Napoca, all of it");
  release();
  // The older save answers late: it is refused, nothing is written over and no question appears.
  await expect.poll(() => puts).toBe(2);
  await expect(city).toHaveValue("Cluj-Napoca, all of it");
  await expect(page.locator("[data-save-clash]")).toHaveCount(0);
  expect(await stored()).toBe("Cluj-Napoca, all of it");
});

test("a team form: keeping mine keeps the other leader's words in the fields I did not touch", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Team Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`;
  const made = await (await page.request.post(api, { headers, data: { action: "role", name: "Synthetic team" } })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/volunteers?tab=teams`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.locator('[data-team-row="Synthetic team"]').click();
  await page.locator("[data-team-sheet]").getByRole("button", { name: "Actions for Synthetic team" }).click();
  await page.getByRole("menuitem", { name: /Edit/ }).click();
  const form = page.locator("[data-role-dialog]"), name = form.locator("#role-name"), clash = form.locator("[data-save-clash]");
  await expect(name).toHaveValue("Synthetic team");
  expect((await page.request.post(api, { headers, data: { action: "role", id: made.id, name: "Their team", description: "Their long words" } })).ok()).toBe(true);
  await name.fill("My team");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(clash).toContainText("Name: Their team");
  await expect(clash).not.toContainText("Their long words");
  const [mine, other] = await Promise.all([clash.getByRole("button", { name: "Keep mine" }).boundingBox(), clash.getByRole("button", { name: "Use theirs" }).boundingBox()]);
  expect(mine!.width).toBeCloseTo(other!.width, 0);
  expect(mine!.y).toBe(other!.y);
  await clash.getByRole("button", { name: "Keep mine" }).click();
  await expect.poll(async () => ((await (await page.request.get(`${api}?from=2026-01-01&to=2026-12-31`)).json()) as { roles: { name: string; description: string }[] }).roles.map((role) => [role.name, role.description])).toEqual([["My team", "Their long words"]]);
});

test("a shift form: a clash asks, shows theirs, and keeping mine keeps the places I did not touch", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Shift Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`;
  const team = await (await page.request.post(api, { headers, data: { action: "role", name: "Synthetic team" } })).json() as { id: string };
  const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
  const shift = { action: "slot", roleId: team.id, title: "Synthetic shift", startsAt: `${day}T10:00:00.000Z`, endsAt: `${day}T11:00:00.000Z`, needed: 1, open: false, eventId: null };
  const made = await (await page.request.post(api, { headers, data: shift })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/volunteers?day=${day}`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  const sheet = page.locator("[data-shift-sheet]");
  await page.locator('[data-shift-row="Synthetic shift"] button').click();
  await sheet.getByRole("button", { name: /^(Actions|More|Shift actions)/ }).filter({ visible: true }).first().click();
  await page.locator("[data-shift-actions]").or(page.getByRole("menu")).first().getByText(/^Edit/).click();
  const form = page.locator("[data-shift-dialog]"), title = form.locator("#shift-title"), clash = form.locator("[data-save-clash]");
  await expect(title).toHaveValue("Synthetic shift");
  // The other leader renames it and asks for more people.
  expect((await page.request.post(api, { headers, data: { ...shift, id: made.id, title: "Their shift", needed: 4 } })).ok()).toBe(true);
  await title.fill("My shift");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(clash).toContainText("Their shift");
  await expect(form.getByRole("button", { name: "Save" })).toBeEnabled();
  await clash.getByRole("button", { name: "Keep mine" }).click();
  await expect(form).toHaveCount(0);
  const stored = async () => ((await (await page.request.get(`${api}?from=${day}&to=${day}`)).json()) as { slots: { title: string; needed: number; startsAt: string }[] }).slots.map((row) => [row.title, row.needed, row.startsAt.slice(11, 16)]);
  await expect.poll(stored).toEqual([["My shift", 4, "10:00"]]);
});

for (const [name, path] of [["Settings", "/account/profile?settings=profile"], ["the profile page", "/account/profile"]] as const) {
  test(`${name}: an answer that never arrives costs nothing, typing on and going to another page`, async ({ page }) => {
    test.setTimeout(300_000);
    await signIn(page, `two-${randomUUID()}@example.invalid`);
    expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Synthetic Ana", cityRegion: null, locale: null } })).ok()).toBe(true);
    await page.goto(path);
    const city = name === "Settings" ? page.getByRole("dialog").getByLabel(/^City/) : page.locator("#account-city");
    await expect(city).toBeEnabled();
    let puts = 0, lose = true;
    // The server stores the save; the connection drops before the answer.
    await page.route("**/api/account/profile", async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      puts++;
      if (!lose) return route.continue();
      await route.fetch();
      await route.abort();
    });
    const stored = async () => ((await (await page.request.get("/api/account/profile")).json()) as { cityRegion: string | null }).cityRegion;
    await city.fill("First words");
    await expect.poll(stored).toBe("First words");
    lose = false;
    await city.fill("First words and the rest");
    await page.goto("/account/notifications");
    // The second save leaves with the page (a request sent while unloading is not intercepted, so it is judged by what is stored).
    await expect.poll(stored).toBe("First words and the rest");
    expect(puts).toBeGreaterThan(0);
  });
}
