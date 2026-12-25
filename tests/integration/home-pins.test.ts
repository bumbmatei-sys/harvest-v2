import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { saveHomeFavorites } from "../../src/server/home-layout";
import { withUser } from "../../src/server/tenancy";
import { ZodError } from "zod";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";
import { isHomePinned, listHomePins, pinToHome, unpinFromHome } from "../../src/server/home-pins";
import { createContact, eraseContact } from "../../src/server/contacts";
import { AccessError } from "../../src/server/permissions";
import { maxHomePins } from "../../src/lib/home-pins";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>, spy: ReturnType<typeof noNetwork>;

beforeAll(async () => {
  spy = noNetwork();
  f = await testDatabase();
  people = await seedPeople(f, "hp", "example.invalid");
}, 90_000);
afterAll(async () => { try { expect(spy).not.toHaveBeenCalled(); } finally { spy?.mockRestore(); await f?.close(); } });

const person = async (name: string) => (await createContact(f.db, people.owner, people.tenant, { name })).id;

describe("Pin to Home (0318)", () => {
  it("keeps each person's pins to themselves, reads titles live and leaves out what is gone", async () => {
    const ana = await person("Synthetic Ana");
    await pinToHome(f.db, people.member, people.tenant, { kind: "person", id: ana });
    await pinToHome(f.db, people.member, people.tenant, { kind: "person", id: ana });
    expect(await listHomePins(f.db, people.member, people.tenant)).toEqual([{ kind: "person", id: ana, title: "Synthetic Ana" }]);
    expect(await isHomePinned(f.db, people.member, people.tenant, "person", ana)).toBe(true);
    expect(await listHomePins(f.db, people.owner, people.tenant)).toEqual([]);
    await unpinFromHome(f.db, people.member, people.tenant, { kind: "person", id: ana });
    expect(await listHomePins(f.db, people.member, people.tenant)).toEqual([]);
    // A pin of a person who is then erased shows nothing.
    await pinToHome(f.db, people.member, people.tenant, { kind: "person", id: ana });
    await eraseContact(f.db, people.owner, people.tenant, ana);
    expect(await listHomePins(f.db, people.member, people.tenant)).toEqual([]);
  });

  it("asks for the right to read the record, refuses unknown records and stops at the limit", async () => {
    const bea = await person("Synthetic Bea");
    // A form needs the forms permission, which a plain member does not have.
    await expect(pinToHome(f.db, people.member, people.tenant, { kind: "form", id: bea })).rejects.toBeInstanceOf(AccessError);
    await expect(pinToHome(f.db, people.member, people.tenant, { kind: "project", id: bea })).rejects.toBeInstanceOf(AccessError);
    await expect(pinToHome(f.db, people.member, people.tenant, { kind: "document", id: bea })).rejects.toBeInstanceOf(ZodError);
    for (let n = 0; n < maxHomePins; n++) await pinToHome(f.db, people.member, people.tenant, { kind: "person", id: await person(`Synthetic pin ${n}`) });
    await expect(pinToHome(f.db, people.member, people.tenant, { kind: "person", id: bea })).rejects.toMatchObject({ status: 409 });
    expect(await listHomePins(f.db, people.member, people.tenant)).toHaveLength(maxHomePins);
    // The erased person's pin from before shows nowhere and takes no place.
    expect((await f.admin.query("select count(*)::int as n from home_pins")).rows[0].n).toBe(maxHomePins + 1);
  }, 60_000);

  it("counts inside the lock, so two pins sent together never pass the limit", async () => {
    await f.admin.query("delete from home_pins");
    for (let n = 0; n < maxHomePins - 1; n++) await pinToHome(f.db, people.member, people.tenant, { kind: "person", id: await person(`Synthetic near ${n}`) });
    const both = [await person("Synthetic first"), await person("Synthetic second")];
    const results = await Promise.allSettled(both.map((id) => pinToHome(f.db, people.member, people.tenant, { kind: "person", id })));
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await listHomePins(f.db, people.member, people.tenant)).toHaveLength(maxHomePins);
  }, 60_000);

  it("puts the person's pins and Home choices in Download my data", async () => {
    await saveHomeFavorites(f.db, people.member, people.tenant, { hiddenGroups: ["recent"] });
    const data = await withUser(f.db, people.member, async (tx) => (await tx.execute<{ v: unknown }>(sql`select public.account_export() v`)).rows[0].v);
    const text = JSON.stringify(data);
    expect(text).toContain('"homePins"');
    expect(text).toContain('"groupOrder"');
  });

  it("shows the app role no one else's rows", async () => {
    const rows = await f.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${people.owner}, true), set_config('app.tenant_id', ${people.tenant}, true)`);
      return (await tx.execute(sql`select * from home_pins`)).rows;
    });
    expect(rows).toEqual([]);
  });
});
