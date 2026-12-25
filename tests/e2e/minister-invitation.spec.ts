import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { blankMinisterProfile } from "../../src/lib/minister-profile";

// U06 step 6: a verified church invites a minister, who answers in their own account. No email is sent. Screenshots go to audit-shots/.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_SHOTS_DIR ?? "audit-shots";
const headers = { origin };

/** Both widths, unless a form is open: crossing the breakpoint swaps the drawer for a dialog and starts it again. */
async function audit(page: Page, name: string, scheme: string, widths = [390, 1440]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${scheme} ${width}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} ${width} horizontal scroll`).toBe(true);
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled", scale: "device" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

for (const scheme of ["light", "dark"] as const) {
  test(`a verified church invites a minister, who accepts with a reply, ${scheme}`, async ({ page, browser }) => {
    test.setTimeout(240_000);
    const name = `Ilie Rowan ${scheme}`, church = `Cedar Chapel ${randomUUID().slice(0, 4)}`;
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page, `mi-${randomUUID()}@example.invalid`);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: church, audience: "church" } })).json()).tenantId as string;
    expect((await page.request.put(`/api/workspaces/${tenant}/profile`, { headers, data: { version: 0, published: true, fields: { name: { value: church, visibility: "public" } },
      locations: [{ name: "Hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] } })).ok()).toBe(true);
    expect((await page.request.put(`/api/workspaces/${tenant}/church-directory`, { headers, data: { optedIn: true, publicVenues: true } })).ok()).toBe(true);

    const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 1) });
    const minister = await context.newPage();
    await minister.emulateMedia({ colorScheme: scheme });
    const ministerEmail = `mi-${randomUUID()}@example.invalid`;
    await signIn(minister, ministerEmail);
    const profile = { ...blankMinisterProfile(name), visibility: "churches", adult: true, roles: ["teacher"], availability: "available", availableUntil: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10) };
    const saved = await minister.request.put("/api/account/minister-profile", { headers, data: profile });
    expect(saved.ok(), await saved.text()).toBe(true);
    const admin = await discoverAdmin();
    try {
      await admin.q("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
      // The team lists people by their account name.
      await admin.q("update users set name = $1 where email = $2", [name, ministerEmail]);

      await page.goto(`/workspaces/${tenant}/ministers`);
      const list = page.locator("[data-minister-directory]");
      await list.getByRole("searchbox", { name: /Search/ }).fill(name);
      await list.getByRole("button", { name: new RegExp(name) }).click();
      // The wide screen's dialog, looked at once.
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByRole("button", { name: "Invite to serve" }).click();
      await audit(page, "invite-form-wide", scheme, [1440]);
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await list.getByRole("searchbox", { name: /Search/ }).fill(name);
      await list.getByRole("button", { name: new RegExp(name) }).click();
      await page.getByRole("button", { name: "Invite to serve" }).click();
      const form = page.locator("[data-invite-form]");
      await form.getByLabel("Role or service").fill("Youth weekend");
      await form.getByLabel("Message").fill("Would you teach at our youth weekend?");
      await form.getByLabel("From").fill(new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
      await audit(page, "invite-form", scheme, [390]);
      await form.getByRole("button", { name: "Continue" }).click();
      await expect(form).toContainText(name);
      await audit(page, "invite-check", scheme, [390]);
      await form.getByRole("button", { name: "Send" }).click();
      const invite = page.locator("[data-invite]");
      await expect(invite).toContainText("Waiting");

      await minister.goto("/account/minister");
      const received = minister.locator("[data-invitation]");
      await expect(received).toContainText(church);
      await audit(minister, "invitations", scheme);
      await received.getByRole("button", { name: new RegExp(`More for ${church}`) }).click();
      await minister.getByRole("menuitem", { name: "Report" }).click();
      await audit(minister, "invitation-report", scheme, [390]);
      await minister.keyboard.press("Escape");
      await received.getByLabel("Reply (optional)").fill("Yes, gladly.");
      await received.getByRole("button", { name: "Accept" }).click();
      await expect(received).toContainText("Accepted");

      await page.reload();
      await list.getByRole("searchbox", { name: /Search/ }).fill(name);
      await list.getByRole("button", { name: new RegExp(name) }).click();
      await expect(invite).toContainText("Accepted");
      await expect(invite).toContainText("Yes, gladly.");
      await expect(invite.getByRole("button", { name: "Invite again" })).toBeVisible();
      await audit(page, "invite-accepted", scheme);

      // Confirming the role is its own step: staff invite them to a team, and only their own yes puts them on it.
      expect((await page.request.post(`/api/workspaces/${tenant}/volunteers`, { headers, data: { action: "role", name: "Teaching team" } })).ok()).toBe(true);
      await invite.getByRole("button", { name: "Invite to a team" }).click();
      const drawer = page.locator('[data-quick-create="serve"]');
      await expect(drawer.getByLabel("Team")).toContainText("Teaching team");
      await expect(drawer.getByLabel("Email")).toHaveCount(0);
      await audit(page, "invite-team-form", scheme, [390]);
      await drawer.getByRole("button", { name: "Invite", exact: true }).click();
      await expect(drawer.locator("[data-invite-shared]")).toBeVisible();
      await drawer.getByRole("button", { name: "Done" }).click();
      await minister.goto("/account/serving");
      await expect(minister.getByText("Teaching team").first()).toBeVisible();
      await audit(minister, "serving-invitation", scheme);
      await minister.getByLabel("I am 18 or older").click();
      await minister.getByRole("button", { name: "Accept" }).click();
      await expect(minister.getByText("You're on the team").first()).toBeVisible();
      await audit(minister, "serving-joined", scheme);
      await page.goto(`/workspaces/${tenant}/volunteers?tab=teams`);
      await page.getByText("Teaching team").first().click();
      await expect(page.getByRole("dialog").getByText(name)).toBeVisible();
      await audit(page, "serving-team", scheme, [390]);
    } finally {
      await admin.q("update minister_profiles set visibility = 'hidden' where display_name = $1", [name]);
      await admin.end();
      await context.close();
    }
  });
}
