import { expect, type Browser } from "@playwright/test";
import { origin, signIn } from "./session";

/**
 * A ministry owned by a different, freshly signed-in account, with `me` (an email) added as its admin.
 * One owned ministry per account (17 Dec 2026): a test that needs a second ministry cannot create it with the account it is signed in as.
 */
export async function ministryOwnedBy(browser: Browser, me: string, name: string, audience = "church") {
  const context = await browser.newContext({ baseURL: origin });
  try {
    const page = await context.newPage();
    await signIn(page);
    const created = await page.request.post("/api/workspaces", { headers: { origin }, data: { audience, name } });
    expect(created.status()).toBe(201);
    const id = (await created.json()).tenantId as string;
    const added = await page.request.put(`/api/workspaces/${id}/members`, { headers: { origin }, data: { email: me, role: "admin" } });
    expect(added.status()).toBe(200);
    return id;
  } finally {
    await context.close();
  }
}
