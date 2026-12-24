import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// A project made with quick create gets its details (so it can be activated) and its team from the project's own screens. Synthetic people only.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: 2 });
const expect = baseExpect.configure({ timeout: 30000 });
const shots = process.env.PROJECT_TEAM_SHOTS ?? "audit-shots/project-team";
const sizes = [["phone", 390, 844], ["desktop", 1440, 900]] as const;

async function shoot(page: Page, name: string, prepare?: () => Promise<void>, touch = "body") {
  for (const scheme of ["light", "dark"] as const) for (const [label, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); await expect(page.locator("[data-hydrated=true]")).toBeVisible(); await page.waitForTimeout(500);
    await prepare?.();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${label} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label} sideways scroll`).toBe(true);
    if (label === "phone") expect(await smallTouchTargets(page, { scope: touch }), `${name} 44px`).toEqual([]);
    await page.screenshot({ path: `${shots}/${name}-${label}-${scheme}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("A quick-created project: edit its details, activate it, and build its team", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `project-team-${randomUUID()}@example.invalid`);
  const named = async (own: Page, name: string) => expect((await own.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  await named(page, "Pastor Grace");
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()).tenantId as string;
  for (const name of ["Ruth Cole", "Daniel Park", "Ana Mendes"]) {
    const context = await browser.newContext({ baseURL: origin }), own = await context.newPage();
    const email = await signIn(own);
    await named(own, name);
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role: "member" } })).status()).toBe(200);
    await context.close();
  }
  const made = await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { origin, "Idempotency-Key": randomUUID() }, data: { name: "Harvest week", type: "custom_project" } });
  expect(made.status()).toBe(201);
  const id = (await made.json()).id as string, url = `/workspaces/${tenant}/campaigns/${id}`;

  // Activation is refused for a half-set-up project, and opens the details drawer with why.
  await page.goto(url);
  const options = async () => { await page.getByRole("button", { name: "Project options" }).click(); };
  const sheet = page.locator("[data-project-sheet]"), edit = page.locator("[data-project-edit]");
  await options();
  await sheet.getByRole("button", { name: "Change status" }).click();
  await sheet.getByRole("button", { name: "Active", exact: true }).click();
  await expect(edit).toBeVisible();
  await edit.getByLabel("About").fill("Seven evenings of music, food and good news.");
  await edit.getByLabel("Place").fill("Riverside Park, Dayton");
  for (const [label, day] of [["Starts", "10"], ["Ends", "16"]] as const) {
    await edit.locator("label", { hasText: label }).locator("button").click();
    await page.getByRole("grid").getByRole("button", { name: new RegExp(` ${day}, \\d{4}`) }).click();
  }
  await edit.getByLabel("Time zone").selectOption("America/New_York");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toHaveCount(0);
  await options();
  await sheet.getByRole("button", { name: "Change status" }).click();
  await sheet.getByRole("button", { name: "Active", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  const openEdit = async () => { await options(); await page.locator("[data-project-edit-open]").click(); await expect(edit).toBeVisible(); };
  await shoot(page, "edit", openEdit, "[data-project-edit]");
  await page.reload();

  // The team: nobody yet, then two people, a leader and an invitation.
  const teamUrl = `${url}?tab=team`, team = page.locator("[data-project-team]"), adding = page.locator("[data-team-add-drawer]");
  await page.goto(teamUrl);
  await expect(team).toContainText("No one is on this team yet");
  await team.locator("[data-team-add]").click();
  await adding.getByRole("combobox", { name: /^Team/ }).selectOption("prayer_intercession");
  for (const name of ["Ruth Cole", "Daniel Park"]) {
    await adding.getByRole("button", { name: `Add ${name}` }).click();
    await expect(adding.getByRole("button", { name: `Add ${name}` })).toHaveCount(0);
  }
  await adding.getByRole("button", { name: "Done" }).click();
  const group = team.locator('[data-team-group="Prayer & Intercession"]');
  await expect(group.locator("[data-team-member]")).toHaveCount(2);
  const person = page.locator("[data-team-person]");
  await group.getByRole("button", { name: /Ruth Cole/ }).click();
  await person.getByRole("switch", { name: "Leads this team" }).click();
  await person.getByRole("button", { name: "Done", exact: true }).click();
  await expect(person).toHaveCount(0);
  await expect(group.locator('[data-team-member="Ruth Cole"]')).toContainText("Leader");
  await group.locator("[data-team-add-to]").click();
  await adding.locator("[data-team-invite]").click();
  await adding.getByLabel("Email").fill("sam@example.invalid");
  await adding.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(team.locator('[data-team-invitation="sam@example.invalid"]')).toContainText("Prayer & Intercession, invited just now");
  // A second team, from the same drawer, and two tasks for one person.
  await group.locator("[data-team-add-to]").click();
  await adding.getByRole("combobox", { name: /^Team/ }).selectOption("volunteers");
  await adding.getByRole("button", { name: "Add Ana Mendes" }).click();
  await expect(adding.getByRole("button", { name: "Add Ana Mendes" })).toHaveCount(0);
  await adding.getByRole("button", { name: "Done" }).click();
  await expect(team.locator('[data-team-group="Volunteers"] [data-team-member]')).toHaveCount(1);
  const ruth = ((await (await page.request.get(`/api/workspaces/${tenant}/campaigns/${id}/team`)).json()) as { people: { userId: string; name: string }[] }).people.find((one) => one.name === "Ruth Cole")!;
  for (const [title, status] of [["Book the prayer room", "todo"], ["Write the prayer list", "done"]] as const)
    expect((await page.request.post(`/api/workspaces/${tenant}/campaigns/${id}/boards/tasks`, { headers: { origin }, data: { board: "general", title, notes: "", assigneeId: ruth.userId, dueDate: "2027-05-01", milestoneId: null, status } })).status()).toBe(201);
  await shoot(page, "team");
  await shoot(page, "add", async () => { await group.locator("[data-team-add-to]").click(); await expect(adding).toBeVisible(); }, "[data-team-add-drawer]");
  await shoot(page, "person", async () => { await group.getByRole("button", { name: /Ruth Cole/ }).click(); await expect(person).toBeVisible(); /* Only the finished task is ticked. */ await expect(person.locator("[data-task-done]")).toHaveCount(1); }, "[data-team-person]");
  await page.reload();
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await team.getByRole("button", { name: "Actions for sam@example.invalid" }).click();
  const invitation = page.locator("[data-team-invite-drawer]");
  await expect(invitation.getByRole("button", { name: "Copy link" })).toBeVisible();
  await invitation.getByRole("button", { name: "Cancel invitation" }).click();
  await expect(team.locator("[data-team-invitation]")).toHaveCount(0);
  await group.getByRole("button", { name: /Daniel Park/ }).click();
  await person.getByRole("button", { name: "Remove from the team" }).click();
  await expect(group.locator("[data-team-member]")).toHaveCount(1);
  // Moving someone is one request: off one team, on the other.
  await group.getByRole("button", { name: /Ruth Cole/ }).click();
  await person.getByRole("combobox", { name: /^Team/ }).selectOption("volunteers");
  await person.getByRole("button", { name: "Done", exact: true }).click();
  await expect(person).toHaveCount(0);
  await expect(team.locator('[data-team-group="Volunteers"] [data-team-member]')).toHaveCount(2);
  await expect(group.locator("[data-team-member]")).toHaveCount(0);
  // Back leaves the team for the project.
  await team.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});
