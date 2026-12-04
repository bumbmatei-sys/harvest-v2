import { readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { navEntries, phoneCreateKinds } from "../../src/lib/navigation";

// Phase 0 final check: every page in the typed navigation registry and the phone menu's create sheet, opened by an owner of one synthetic
// ministry at 390x844 and 1440x900, light and dark. Each combination must have no console or page errors, no sideways scroll, no visible
// text under 12px and, on a phone, every visible button, link and field at least 44px tall. Screens are not fixed here: a failing
// combination is listed in `todo` with its reason and marked test.fail(), so the list is the to-do list. Synthetic data, local test database.
// CI runs this file in its own browser job (tag @phase0-audit; the six shards leave it out with --grep-invert). Playwright shards by test
// count in contiguous blocks, so its 244 short cases would otherwise fill two or three shards and push the other specs onto the rest.

// `dialog`: the create intent opens a dialog or menu on the list page (the article intent only focuses the New article field).
type Page0 = { id: string; path: string; dialog?: boolean };
// Registry pages that are live (planned entries are never rendered or linked), then the phone + sheet's create pages and create dialogs.
const pages: Page0[] = [
  ...navEntries.filter((entry) => entry.status !== "planned").map((entry) => ({ id: entry.id, path: entry.path })),
  ...phoneCreateKinds.map((kind) => ({ id: `create-${kind.id}`, path: kind.intent ? `${kind.path}?create=${kind.intent}` : kind.path, dialog: kind.intent !== undefined && kind.intent !== "article" })),
];
const viewports = [{ name: "phone", width: 390, height: 844 }, { name: "desktop", width: 1440, height: 900 }] as const;
const schemes = ["light", "dark"] as const;

/**
 * Known failures, the Phase 0 to-do list: "<page id>@<phone|desktop>[-<light|dark>]" (or "<page id>" for every combination) and the reason.
 * Remove an entry when its screen is fixed: the combination then has to pass (an entry that starts passing fails as "expected to fail").
 */
const todo: Record<string, string> = {
  "people@phone": "under 44px: input \"Search people\" 36px; text 11px: dock tab labels",
  "companies@phone": "under 44px: input \"Search organizatio\" 36px; text 11px: dock tab labels",
  "pipelines@phone": "under 44px: button \"New deal\" 32px, button \"Board\" 36px, button \"List\" 36px +5 more; text 11px: dock tab labels",
  "crmReports@phone": "text 11px: dock tab labels",
  "crmForms@phone": "text 11px: dock tab labels",
  "imports@phone": "text 11px: dock tab labels",
  "calendar@phone": "text 11px: dock tab labels",
  "tasks@phone": "under 44px: input \"Search tasks\" 36px, button \"Add task\" 32px; text 11px: dock tab labels",
  "documents@phone": "text 11px: dock tab labels",
  "campaigns@phone": "text 11px: dock tab labels",
  "followUp@phone": "text 11px: dock tab labels",
  "events@phone": "text 11px: dock tab labels",
  "files@phone": "text 11px: dock tab labels",
  "fundraising@phone": "under 44px: input \"Search\" 36px; text 11px: dock tab labels",
  "waysToGive@phone": "text 11px: dock tab labels",
  "discover@phone": "text 11px: dock tab labels, \"0\"",
  "socialPublish@phone": "text 11px: dock tab labels",
  "planner@phone": "text 11px: dock tab labels",
  "inbox@phone": "text 11px: dock tab labels",
  "autoDm@phone": "text 11px: dock tab labels, \"Sending off\"",
  "ads@phone": "text 11px: dock tab labels",
  "socialAnalytics@phone": "text 11px: dock tab labels",
  "newsletterAnalytics@phone": "text 11px: dock tab labels",
  "newsletterCampaigns@phone": "text 11px: dock tab labels",
  "newsletterAutomations@phone": "text 11px: dock tab labels",
  "newsletterAudience@phone": "under 44px: input \"Search people\" 36px; text 11px: dock tab labels",
  "signupForms@phone": "text 11px: dock tab labels",
  "newsletterSender@phone": "under 44px: unlabelled button 18px; text 11px: dock tab labels",
  "linkInBio@phone": "text 11px: dock tab labels, \"Draft\"",
  "articles@phone": "text 11px: dock tab labels",
  "communities@phone": "text 11px: dock tab labels",
  "courses@phone": "text 11px: dock tab labels",
  "products@phone": "text 11px: dock tab labels",
  "crmFields@phone": "under 44px: button \"New field\" 32px",
  "pipelineSettings@phone": "under 44px: button \"New pipeline\" 32px, button \"Add stage\" 32px, button \"Actions for Pipeli\" 32px +18 more",
  "appearance@phone": "under 44px: input \"Find a theme\" 36px",
  "ministrySettings@phone": "under 44px: unlabelled button 16px",
  "homeOverview@phone": "text 11px: dock tab labels, \"In this ministry\"",
  "homeActivity@phone": "text 11px: dock tab labels",
  "create-task@phone": "under 44px: unlabelled input 36px, select \"No priorityLowMedi\" 36px, select \"UnassignedAvery Sa\" 36px +4 more; text 11px: dock tab labels",
  "create-document@phone": "text 11px: dock tab labels",
  "create-upload@phone": "under 44px: unlabelled input 36px, select \"Private to ministr\" 36px, button \"Upload file\" 36px; text 11px: dock tab labels",
  "create-event@phone": "under 44px: a \"Events\" 20px; text 11px: \"Draft\"",
  "create-person@phone": "under 44px: unlabelled input 36px, button \"Cancel\" 36px, button \"Save person\" 36px; text 11px: dock tab labels",
  "create-organization@phone": "under 44px: unlabelled input 36px, button \"Cancel\" 36px, button \"Save organization\" 36px; text 11px: dock tab labels",
  "create-pipeline@phone": "under 44px: unlabelled input 36px, button \"Cancel\" 36px, button \"Save\" 36px",
  "create-fundraiser@phone": "under 44px: unlabelled input 36px; text 11px: dock tab labels",
  "create-newsletter@phone": "text 11px: dock tab labels",
  "create-automation@phone": "under 44px: select \"Someone joins a si\" 36px; text 11px: dock tab labels",
  "create-article@phone": "text 11px: dock tab labels",
  "create-linkInBio@phone": "text 11px: dock tab labels, \"Draft\"",
  "create-adCampaign@phone": "under 44px: a \"Ads\" 20px; text 11px: \"Draft\"",
  "create-autoDm@phone": "text 11px: \"Sending off\"",
  "create-course@phone": "under 44px: a \"Courses\" 20px, unlabelled input 36px; text 11px: \"Draft\"",
  "create-digitalProduct@phone": "under 44px: a \"Products\" 20px, unlabelled input 36px; text 11px: \"Draft\"",
  "create-community@phone": "under 44px: unlabelled input 36px; text 11px: dock tab labels",
  "people@desktop": "text 11px: \"People are private t...\"",
  "companies@desktop": "text 11px: \"Organizations are pr...\"",
  "discover@desktop": "text 11px: \"0\"",
  "autoDm@desktop": "text 11px: \"Sending off\"",
  "newsletterAudience@desktop": "text 11px: \"Subscribed means a r...\"",
  "linkInBio@desktop": "console: a resource answers 404 (Not Found); text 11px: \"Draft\"",
  "homeOverview@desktop": "text 11px: \"In this ministry\"",
  "create-event@desktop": "text 11px: \"Draft\"",
  "create-person@desktop": "text 11px: \"People are private t...\"",
  "create-organization@desktop": "text 11px: \"Organizations are pr...\"",
  "create-linkInBio@desktop": "console: a resource answers 404 (Not Found); text 11px: \"Draft\"",
  "create-adCampaign@desktop": "text 11px: \"Draft\"",
  "create-autoDm@desktop": "text 11px: \"Sending off\"",
  "create-course@desktop": "text 11px: \"Draft\", \"Course\", \"Free\"",
  "create-digitalProduct@desktop": "text 11px: \"Draft\", \"Download\", \"Free\"",
};
const reasonFor = (id: string, viewport: string, scheme: string) => todo[`${id}@${viewport}-${scheme}`] ?? todo[`${id}@${viewport}`] ?? todo[id];
type Check = "console" | "scroll" | "size" | "text";
/** The checks a todo reason names; a listed case must fail exactly these, so a new or unrelated failure still fails the run. */
const checksIn = (reason: string): Check[] => ([["console", "console:"], ["scroll", "scroll:"], ["size", "under 44px:"], ["text", "text 11px:"]] as const)
  .filter(([, marker]) => reason.includes(marker)).map(([check]) => check);

type Owner = { storageState: Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>; tenant: string };
// One owner and one ministry per run: the first worker signs in and saves the session beside the run's mailbox; later workers (and a worker
// restarted after an expected failure) reuse it.
const audit = test.extend<object, { owner: Owner }>({
  owner: [async ({ browser }, provide, workerInfo) => {
    const file = `${process.env.HARVEST_E2E_MAILBOX}.phase0-audit.json`;
    let owner = await readFile(file, "utf8").then((text) => JSON.parse(text) as Owner).catch(() => null);
    if (!owner) {
      const context = await browser.newContext({ baseURL: workerInfo.project.use.baseURL }), page = await context.newPage();
      await signIn(page);
      expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Avery Sample", locale: null, cityRegion: null } })).ok()).toBe(true);
      const created = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } });
      expect(created.ok()).toBe(true);
      // The phone menu (Harvest Mobile) is the phone layout being audited; outside production it is a preview behind this cookie.
      await context.addCookies([{ name: "harvest-phone-menu", value: "on", url: origin }]);
      owner = { storageState: await context.storageState(), tenant: (await created.json()).tenantId as string };
      await context.close();
      await writeFile(file, JSON.stringify(owner), { mode: 0o600 });
    }
    await provide(owner);
  }, { scope: "worker" }],
  storageState: async ({ owner }, provide) => provide(owner.storageState),
});

/** Visible text under 12px, as "TAG text size" lines (screen-reader-only and hidden text excluded). */
function smallText(page: Page) {
  return page.evaluate(() => {
    const found = new Map<string, string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim(), parent = node.parentElement;
      if (!text || !parent || ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName)) continue;
      const size = parseFloat(getComputedStyle(parent).fontSize);
      if (size >= 11.95) continue;
      const box = parent.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1 || box.right <= 0 || box.left >= innerWidth) continue;
      if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const line = `${parent.tagName} "${text.replace(/\s+/g, " ").slice(0, 24)}" ${Math.round(size * 10) / 10}px`;
      found.set(line, line);
    }
    return [...found.values()];
  });
}

audit.describe("phase 0 audit", { tag: "@phase0-audit" }, () => {
  audit("every todo entry names a page in the audit", () => {
    expect(Object.keys(todo).map((key) => key.split("@")[0]).filter((id) => !pages.some((target) => target.id === id))).toEqual([]);
  });
  for (const viewport of viewports) for (const scheme of schemes) audit.describe(`${viewport.name} ${scheme}`, () => {
    audit.use({ viewport: { width: viewport.width, height: viewport.height }, colorScheme: scheme, reducedMotion: "reduce" });
    for (const target of pages) audit(`${target.id} ${viewport.name} ${scheme}`, async ({ page, owner }) => {
      const errors: string[] = [];
      page.on("console", (message) => { if (message.type() === "error") errors.push(message.text().slice(0, 160)); });
      page.on("pageerror", (error) => errors.push(`page: ${error.message.slice(0, 160)}`));
      // Loading the page and opening its create dialog are hard requirements for every case, listed or not.
      const response = await page.goto(`/workspaces/${owner.tenant}${target.path}`);
      expect(response?.status(), "status").toBeLessThan(400);
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
      // The same theme switch the other specs use: the attributes the theme bootstrap sets for the emulated scheme.
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
      if (target.dialog) await expect(page.getByRole("dialog").or(page.getByRole("menu")).first()).toBeVisible({ timeout: 15_000 });
      await settleForAxe(page);

      const scroll = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
      const found: Record<Check, string[]> = {
        console: errors,
        scroll: scroll.scrollWidth > scroll.clientWidth + 1 ? [`scrollWidth ${scroll.scrollWidth} > clientWidth ${scroll.clientWidth}`] : [],
        size: viewport.name === "phone" ? await smallTouchTargets(page, { heightOnly: true }) : [],
        text: await smallText(page),
      };
      const failing = (Object.keys(found) as Check[]).filter((check) => found[check].length > 0);
      const reason = reasonFor(target.id, viewport.name, scheme);
      if (reason !== undefined) {
        expect(failing, `checks failing against the todo entry "${reason}"`).toEqual(checksIn(reason));
        audit.fail(true, reason);
      }
      expect(failing.map((check) => `${check}: ${found[check].join(" | ")}`)).toEqual([]);
    });
  });
});
