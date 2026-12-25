import { createHmac, randomBytes } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { kitScale } from "./helpers/kit-shots";

// The page behind the unsubscribe link in an email. The database rules are covered by the integration tests; here the answers are stubbed,
// except for the redirect and the dead link, which run against the real server.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: kitScale });
const evidence = "docs/screenshots/newsletter-stop";
const token = `${"a".repeat(43)}.${"b".repeat(43)}`;
const view = { scope: "list", hint: "m•••@example.org", ministry: "Grace Church", list: "Weekly news", visit: "http://localhost/@grace", again: "http://localhost/subscribe/weekly" };

test("stop newsletter emails: the link changes nothing until the button, then offers the way back", async ({ page }) => {
  test.setTimeout(300000);
  await mkdir(evidence, { recursive: true });
  const posts: Record<string, unknown>[] = [];
  let stopped = false;

  // The link in an email goes to the page, with the token moved out of what a server sees.
  const hop = await page.request.get(`/api/newsletter/unsubscribe?token=${token}`, { maxRedirects: 0 });
  expect(hop.status()).toBe(303);
  expect(hop.headers().location).toBe(`/newsletter/unsubscribe#token=${token}`);

  // A dead link (real server): a plain page with a way on.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/api/newsletter/unsubscribe?token=${token}`);
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the home page" })).toBeVisible();
  expect(page.url()).not.toContain(token);
  await page.screenshot({ path: `${evidence}/gone-phone-light.png`, fullPage: true });

  await page.route("**/api/newsletter/unsubscribe", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    posts.push(body);
    if (body.view) return route.fulfill({ json: { view: stopped ? null : view } });
    stopped = true;
    return route.fulfill({ status: 202, json: { accepted: true } });
  });

  async function pictures(name: string) {
    for (const [label, width, height] of [["phone", 390, 844], ["computer", 1440, 900]] as const) for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
  }

  await page.goto("about:blank");
  await page.goto(`/newsletter/unsubscribe#token=${token}`);
  await expect(page.getByRole("heading", { name: "Stop these emails?" })).toBeVisible();
  await expect(page.getByText("m•••@example.org")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /This newsletter/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Everything from Grace Church/ })).not.toBeChecked();
  expect(posts.filter((body) => !body.view)).toEqual([]);
  await pictures("ask");

  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  await expect(page.getByText("You won't get Weekly news any more.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Visit Grace Church" })).toHaveAttribute("href", view.visit);
  await expect(page.getByRole("link", { name: "Subscribe again" })).toHaveAttribute("href", view.again);
  expect(posts.filter((body) => !body.view)).toEqual([{ scope: "list", token }]);
  await pictures("done");

  // Ticking "Everything" sends the one action that stops everything.
  stopped = false; posts.length = 0;
  await page.goto("about:blank");
  await page.goto(`/newsletter/unsubscribe#token=${token}`);
  await page.getByRole("checkbox", { name: /Everything from Grace Church/ }).click();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByText("You won't get emails from Grace Church any more.")).toBeVisible();
  expect(posts.filter((body) => !body.view)).toEqual([{ everything: true, token }]);
});

// Real answers end to end: a real link, the real page, the published page and sign-up form, and the real unsubscribe.
test("stop newsletter emails with real answers", async ({ page }) => {
  test.setTimeout(300000);
  const headers = { origin };
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  const ok = async (response: Awaited<ReturnType<typeof page.request.post>>) => { expect(response.ok(), await response.text()).toBe(true); return response.json() as Promise<{ id: string; tenantId: string; definition: { revision: number } }>; };
  const audience = (await ok(await page.request.post(`${api}/newsletter/audiences`, { headers, data: { name: "Congregation" } }))).id as string;
  const list = (await ok(await page.request.post(`${api}/newsletter/lists`, { headers, data: { audienceId: audience, name: "Weekly news" } }))).id as string;
  const contact = (await ok(await page.request.post(`${api}/contacts`, { headers, data: { name: "Maria Example", email: "maria@example.test", notes: "" } }))).id as string;
  await ok(await page.request.post(`${api}/contacts/${contact}/consents`, { headers, data: { purpose: "newsletter", channel: "email", status: "granted", noticeVersion: "notice-v1", source: "test", evidence: "Synthetic" } }));
  const subscriber = (await ok(await page.request.post(`${api}/newsletter/subscribers`, { headers, data: { contactId: contact } }))).id as string;
  await ok(await page.request.put(`${api}/newsletter/lists/${list}/subscribers/${subscriber}`, { headers, data: { state: "subscribed", version: 0 } }));
  const form = (await ok(await page.request.post(`${api}/newsletter/forms`, { headers, data: { listIds: [list] } }))).id as string;
  const { definition } = await ok(await page.request.get(`${api}/crm/forms/${form}`));
  const slug = `stop-news-${Date.now().toString(36)}`, handle = `grace-${Date.now().toString(36)}`;
  await ok(await page.request.post(`${api}/crm/forms/${form}/publication`, { headers, data: { action: "publish", slug, revision: definition.revision } }));

  // The link as the sending worker would make it, and a published public page. Synthetic rows only, on the throwaway database.
  const nonce = randomBytes(32).toString("base64url");
  const key = Buffer.from(await readFile(`${process.env.HARVEST_E2E_MAILBOX}.newsletter-key`, "utf8"), "hex");
  const link = `${nonce}.${createHmac("sha256", key).update("newsletter-preference-list").update(":").update(nonce).digest("base64url")}`;
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    await admin.query(`insert into bio_pages (tenant_id, handle, status, draft, published, published_at, created_by)
      select $1, $2, 'published', '{"kind":"bio-v1"}', '{"kind":"bio-v1"}', now(), user_id from workspace_members where tenant_id = $1 limit 1`, [tenant, handle]);
    await admin.query("select set_config('app.newsletter_hint', 'm•••@example.test', false), set_config('app.tenant_id', $1, false)", [tenant]);
    await admin.query(`insert into newsletter_preference_tokens (token_hash, tenant_id, subscriber_id, list_id, scope, email_proof, expires_at, suppression_hash, suppression_key_version)
      select public.nl02_hash($1), $2, $3, $4, 'list', public.nl02_hash($1 || ':identifier:' || i.id::text), now() + interval '1 day', repeat('a', 64), '1'
      from contact_identifiers i where i.tenant_id = $2 and i.contact_id = $5 and i.kind = 'email'`, [nonce, tenant, subscriber, list, contact]);

    await page.context().clearCookies();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/api/newsletter/unsubscribe?token=${link}`);
    await expect(page.getByText("m•••@example.test")).toBeVisible();
    await page.getByRole("button", { name: "Unsubscribe" }).click();
    await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Visit Grace Church" })).toHaveAttribute("href", new RegExp(`/@${handle}$`));
    await expect(page.getByRole("link", { name: "Subscribe again" })).toHaveAttribute("href", new RegExp(`/subscribe/${slug}$`));
    const { rows } = await admin.query("select state from newsletter_subscriptions where tenant_id = $1 and subscriber_id = $2", [tenant, subscriber]);
    expect(rows).toEqual([{ state: "unsubscribed" }]);
  } finally { await admin.end(); }
  const headersOfPage = (await page.request.get("/newsletter/unsubscribe")).headers();
  expect(headersOfPage["referrer-policy"]).toBe("no-referrer");
});
