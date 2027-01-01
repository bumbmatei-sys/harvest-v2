import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The front door's size cap (src/lib/request-caps.ts) on the built server: a unit test cannot show that the route still gets the whole body.
const headers = { origin };

test("a body over the cap is refused in plain words, and a large import arrives whole", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const refused = await page.request.post("/api/workspaces", { headers, data: { name: "a".repeat(1_100_000), audience: "church" }, timeout: 180_000 });
  expect(refused.status()).toBe(413);
  expect(await refused.json()).toEqual({ error: "This is too large to save. Make it shorter or split it." });
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: `Cap Church ${Date.now().toString(36)}`, audience: "church" } })).json()).tenantId as string;
  // A 5 MB file full of quotes weighs about twice that as sent: the largest import the screen can make.
  const send = (csv: string, key: string) => page.request.post(`/api/workspaces/${tenant}/crm/imports`, { headers, timeout: 180_000,
    data: { entity: "person", onMatch: "fill", clientKey: `00000000-0000-4000-8000-00000000000${key}`, fileName: "people.csv", csv } });
  const imported = await send(`Name,Notes\r\n${Array.from({ length: 4999 }, (_, row) => `Person ${row},"${'""'.repeat(515)}"\r\n`).join("")}`, "1");
  expect(imported.status(), await imported.text()).toBeLessThan(300);
  // Past what the server keeps by default (10 MB) and under this route's cap: the route still reads all of it and answers about the file.
  const oversized = await send("a".repeat(11 * 1024 * 1024), "2");
  expect(await oversized.json()).toMatchObject({ error: "The file is larger than 5 MB." });
});
