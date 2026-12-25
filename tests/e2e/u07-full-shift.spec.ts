import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// A yes to a team when an invited shift is already full: the person sees which and what else has places, and the leader sees it on the team.
test("a full shift is told to the person who says yes and to the leader", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const shots = process.env.SHIFT_SHOTS ?? "audit-shots/shift-cancel";
  await mkdir(shots, { recursive: true });
  const shot = async (target: typeof page, name: string) => {
    for (const [width, height] of [[390, 844], [1440, 900]] as const) for (const mode of ["light", "dark"] as const) {
      await target.setViewportSize({ width, height });
      await target.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await target.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(target);
      await target.screenshot({ path: `${shots}/${name}-${width}-${mode}.png` });
    }
    await target.setViewportSize({ width: 390, height: 844 });
  };
  await signIn(page, `full-leader-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Full Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`;
  const post = async (data: unknown, url = api) => { const response = await page.request.post(url, { headers, data }); expect(response.ok()).toBe(true); return response.json() as Promise<{ id: string }>; };
  const team = await post({ action: "role", name: "Welcome team" });
  const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const slot = (title: string, needed: number, hour: number) => post({ action: "slot", roleId: team.id, title, needed, startsAt: `${day}T${hour}:00:00Z`, endsAt: `${day}T${hour + 1}:00:00Z` });
  const first = await slot("Morning welcome", 1, 10);
  await slot("Evening welcome", 2, 17);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: 2 });
  const other = await browser.newContext({ reducedMotion: "reduce" });
  try {
    const helper = await context.newPage(), email = `full-helper-${randomUUID()}@example.invalid`;
    await signIn(helper, email);
    expect((await helper.request.put("/api/account/profile", { headers, data: { name: "Maria Ochoa", locale: null, cityRegion: null } })).ok()).toBe(true);
    await post({ roleId: team.id, email, slotIds: [first.id] }, `${api}/invitations`);
    // Someone else takes the only place before the answer.
    const taker = await other.newPage(), takerEmail = `full-taker-${randomUUID()}@example.invalid`;
    await signIn(taker, takerEmail);
    expect((await taker.request.put("/api/account/profile", { headers, data: { name: "James Turner", locale: null, cityRegion: null } })).ok()).toBe(true);
    const taken = await post({ roleId: team.id, email: takerEmail, slotIds: [first.id] }, `${api}/invitations`);
    expect((await taker.request.post("/api/account/serving/invitations", { headers, data: { id: taken.id, action: "accept", adult: true } })).ok()).toBe(true);

    await helper.goto("/account/serving");
    await expect(async () => { await helper.getByRole("checkbox").check({ timeout: 2_000 }); await helper.getByRole("button", { name: "Accept", exact: true }).click({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
    const full = helper.locator("[data-serving-full]");
    await expect(full).toContainText("Morning welcome");
    await expect(full).toContainText("Evening welcome");
    await expect(helper.locator("[data-serving-invitation]")).toHaveCount(0);
    await shot(helper, "full-person");
    await full.getByRole("button", { name: "Got it" }).click();
    await expect(full).toHaveCount(0);
  } finally { await context.close(); await other.close(); }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/volunteers?tab=teams&team=${team.id}`);
  const row = page.locator("[data-team-sheet] [data-invite-full]");
  await expect(row).toContainText("Full: Morning welcome");
  await shot(page, "full-leader");
});
