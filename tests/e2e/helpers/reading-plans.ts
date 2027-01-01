import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect, type Page } from "./test";
import { ownAddress } from "./session";

// Shared by the reading plan specs: sign-in on the page itself and a synthetic ministry's approved plans.
/** Signs in on the sign-in page itself, so the return path it was opened with is the one used. */
export async function signInHere(page: Page, email: string) {
  await ownAddress(page);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    code = lines.map((line) => JSON.parse(line)).find((mail) => mail.to === email)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return code.length;
  }).toBe(6);
  await page.locator('input[autocomplete="one-time-code"]').fill(code);
  // Signed in: wait until the next page is there and its streamed pieces are in place (helpers/test.ts).
  await page.waitForURL((url) => url.pathname !== "/sign-in");
}

export async function database<T>(run: (admin: Client) => Promise<T>) {
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { return await run(admin); } finally { await admin.end(); }
}

/** Long enough to need scrolling, so the reader's stops can be tested. */
export const long = Array.from({ length: 14 }, (_, index) => `Synthetic paragraph ${index + 1}. Words written for a test, long enough to fill a few lines of the reading column, so that the devotional is taller than the screen and has to be scrolled to its end.`).join("\n\n");
const made = [
  ["Walking with John", ["faith", "love"], ["JHN"], 7], ["Peace in the storm", ["peace", "anxiety"], ["PSA", "MAT"], 3], ["Hope for tired hearts", ["hope", "depression"], ["ROM", "PSA"], 10],
  ["When anger rises", ["anger", "forgiveness"], ["EPH", "JAS"], 4], ["Healing, slowly", ["healing", "grief"], ["PSA", "ISA"], 14], ["Love that stays", ["love", "marriage", "relationships"], ["1CO", "JHN"], 6],
  ["Praying again", ["prayer"], ["MAT", "PHP"], 5], ["Made on purpose", ["purpose", "salvation"], ["EPH", "ROM"], 8], ["At home with Proverbs", ["family", "relationships"], ["PRO"], 31],
  ["Psalms for the night", ["anxiety", "hope"], ["PSA"], 7], ["The Sermon on the Mount", ["faith"], ["MAT"], 9], ["First steps", ["salvation", "faith"], ["JHN", "ROM"], 3],
] as const;

/** Approved plans of a synthetic ministry, written directly: review has its own integration tests. */
export async function seedPlans(mark: string) {
  return database(async (admin) => {
    const tenant = randomUUID(), ids: Record<string, string> = {};
    await admin.query("insert into users (id, name, email) values ($1, 'Synthetic Author', $2)", [tenant, `${tenant}@example.test`]);
    await admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Synthetic Fellowship', $2)", [tenant, tenant]);
    for (const [at, [name, topics, books, days]] of made.entries()) {
      const plan = JSON.stringify({ title: mark ? `${name} ${mark}` : name, description: "A short, synthetic plan to read a little each day. Each day has a few verses and some words about them, so you can sit with them before the day gets busy.", topics, cover: null,
        days: Array.from({ length: days }, (_, day) => ({ id: randomUUID(), devotional: { title: "Begin where you are", text: day === 0 ? long : "Synthetic devotional words." },
          passages: [{ book: books[day % books.length], chapter: books[day % books.length] === "PSA" ? 117 : 1, verse: 1, endVerse: 2 }, { book: "PSA", chapter: 100 }] })) });
      ids[name] = (await admin.query("insert into reading_plans (tenant_id, draft, published, status, published_at) values ($1, $2, $2, 'approved', now() - make_interval(secs => $3)) returning id", [tenant, plan, at])).rows[0].id;
    }
    return ids;
  });
}

