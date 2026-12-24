import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A priced download while selling is closed: "Not open yet", and no price, sale, countdown or switched-off button anywhere. Synthetic data only.
test("a priced download shows no amount and no dead button", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await signIn(page, `priced-${randomUUID()}@example.invalid`);
  const send = async (method: "post" | "put", path: string, data: unknown) => {
    const response = await page.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; tenantId: string; version: number };
  };
  const { tenantId } = await send("post", "/api/workspaces", { name: "Grace Church", audience: "church" });
  const api = `/api/workspaces/${tenantId}`, slug = `guide-${randomUUID().slice(0, 8)}`;
  const bytes = Buffer.from("A synthetic guide.\n");
  const created = await (await page.request.post(`${api}/files`, { headers: { origin }, data: { name: "guide.txt", mime: "text/plain", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" } })).json() as { file: { id: string }; upload: { url: string; headers: Record<string, string> } };
  expect((await page.request.put(created.upload.url, { headers: created.upload.headers, data: bytes })).ok()).toBe(true);
  expect((await page.request.post(`${api}/files/${created.file.id}/confirm`, { headers: { origin } })).status()).toBe(200);
  const fileId = created.file.id;
  const item = await send("post", `${api}/catalog`, { kind: "download", slug, title: "Prayer guide", summary: "A printable guide.", visibility: "public", fileIds: [fileId] });
  await send("put", `${api}/catalog/${item.id}/state`, { version: item.version, state: "published" });
  // Someone gets it while it is still free.
  await send("post", `/api/catalog/${slug}/enrolment`, {});
  const { landing } = (await (await page.request.get(`${api}/catalog/${item.id}/landing`)).json()) as { landing: Record<string, unknown> };
  const day = 86_400_000;
  await send("put", `${api}/catalog/${item.id}/landing`, { ...landing, price: { cents: 4900, currency: "EUR" }, sale: { cents: 2900, startsAt: new Date(Date.now() - day).toISOString(), endsAt: new Date(Date.now() + 2 * day).toISOString() } });
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: "reduce" }), anon = await context.newPage();
    await anon.goto(`/products/${slug}`);
    await expect(anon.getByRole("heading", { name: "Prayer guide", level: 1 }).filter({ visible: true })).toBeVisible();
    await expect(anon.getByText("Not open yet").filter({ visible: true }).first()).toBeVisible();
    await expect(anon.getByRole("button", { name: /buy/i })).toHaveCount(0);
    await expect(anon.getByRole("link", { name: /get it|price/i })).toHaveCount(0);
    // Nothing of the amounts reaches the browser at all.
    const html = await anon.content();
    expect(html).not.toMatch(/€\s?(49|29)\b|cents\\?"?:\s?(4900|2900)/);
    await expect(anon.locator("body")).not.toContainText("Sale ends");
    // The two public data addresses say there is a price, and never how much.
    for (const path of [`/api/catalog/${slug}`, `/api/public/ministries/${tenantId}/catalog`]) expect(await (await anon.request.get(path)).text()).not.toMatch(/"cents"|€/);
    await context.close();
    // Who already has it keeps it, and is never told it is not open.
    await page.setViewportSize({ width, height });
    await page.goto(`/products/${slug}`);
    await expect(page.getByText("You have this download.").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("Not open yet").filter({ visible: true })).toHaveCount(0);
  }
});
