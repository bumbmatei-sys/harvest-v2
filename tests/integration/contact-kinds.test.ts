import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createContact, eraseContact, getContact, listContacts, patchContact, setContactKinds } from "../../src/server/contacts";
import { getTimeline } from "../../src/server/activity";
import { exportCount, exportRecords } from "../../src/server/crm-export";
import { commitImport, createImport, previewImport, rollbackImport, updateImport } from "../../src/server/crm-imports";
import { mergeContacts } from "../../src/server/crm-merge";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { parseCsvRecords } from "../../src/lib/csv";

// 0315 "Kind of person": a label set by hand (member, visitor, donor), with row security. Synthetic data and @example.invalid only.
let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string, otherTenant: string;
const owner = "kind-owner", member = "kind-member", viewer = "kind-viewer", stranger = "kind-stranger";
const person = (name: string, extra: Record<string, unknown> = {}) => createContact(f.db, owner, tenant, { name, ...extra } as never) as Promise<{ id: string; version: number }>;
const kindsOf = async (id: string) => (await getContact(f.db, owner, tenant, id)).kinds;
const history = async (id: string) => (await getTimeline(f.db, owner, tenant, "person", id)).items.filter((item) => "action" in item && item.action === "contact.kinds_update") as unknown as { added: string[]; removed: string[] }[];

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  vi.stubEnv("DATABASE_URL", f.appURL);
  await f.db.insert(users).values([owner, member, viewer, stranger].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  tenant = (await createWorkspace(f.db, owner, "Kinds ministry")).tenantId;
  otherTenant = (await createWorkspace(f.db, stranger, "Other kinds ministry")).tenantId;
  await putMember(f.db, owner, tenant, `${member}@example.invalid`, "member");
  await putMember(f.db, owner, tenant, `${viewer}@example.invalid`, "viewer");
}, 240_000);
afterAll(async () => { await f?.close(); });

describe("kind of person", () => {
  it("is empty unless someone sets it, and a change is one history line", async () => {
    const plain = await person("Plain Synthetic");
    expect(await kindsOf(plain.id)).toEqual([]);
    const chosen = await person("Chosen Synthetic", { kinds: ["donor", "member", "donor"] });
    expect(await kindsOf(chosen.id)).toEqual(["member", "donor"]);
    expect(await history(chosen.id)).toMatchObject([{ added: ["member", "donor"], removed: [] }]);
    const updated = await patchContact(f.db, member, tenant, chosen.id, { version: chosen.version, kinds: ["visitor"] }) as { version: number };
    expect(await kindsOf(chosen.id)).toEqual(["visitor"]);
    expect((await history(chosen.id))[0]).toMatchObject({ added: ["visitor"], removed: ["member", "donor"] });
    expect(updated.version).toBeGreaterThan(chosen.version);
    expect(() => patchContact(f.db, owner, tenant, chosen.id, { version: updated.version, kinds: ["elder"] } as never)).toThrow();
  });

  it("changes many at once for people who may edit, and nobody else", async () => {
    const one = await person("Bulk One"), two = await person("Bulk Two", { kinds: ["visitor"] });
    const ids = [one.id, two.id, randomUUID()];
    expect(await setContactKinds(f.db, member, tenant, { ids, add: ["visitor"] })).toEqual({ changed: 1, ids: [one.id] });
    expect(await setContactKinds(f.db, member, tenant, { ids, add: ["donor"], remove: ["visitor"] })).toMatchObject({ changed: 2 });
    expect([await kindsOf(one.id), await kindsOf(two.id)]).toEqual([["donor"], ["donor"]]);
    await expect(setContactKinds(f.db, viewer, tenant, { ids, add: ["member"] })).rejects.toMatchObject({ status: 403 });
    await expect(setContactKinds(f.db, stranger, tenant, { ids, add: ["member"] })).rejects.toMatchObject({ status: 403 });
    // Another ministry's ids change nothing there.
    expect(await setContactKinds(f.db, stranger, otherTenant, { ids, add: ["member"] })).toEqual({ changed: 0, ids: [] });
    for (const bad of [{ ids, add: [] }, { ids, add: ["member"], remove: ["member"] }, { ids: [], add: ["member"] }]) {
      expect(() => setContactKinds(f.db, owner, tenant, bad)).toThrow();
    }
    // The label is read with the person: whoever may not read people does not see it either.
    await expect(getContact(f.db, viewer, tenant, one.id)).rejects.toMatchObject({ status: 403 });
    expect((await getContact(f.db, member, tenant, one.id)).kinds).toEqual(["donor"]);
  });

  it("filters the list, the count and the export the same way", async () => {
    for (const filter of ["kind~any_of~donor", "kind~none_of~donor", "kind~is_empty~", "kind~is_not_empty~", "kind~any_of~member,visitor"]) {
      const list = await listContacts(f.db, member, tenant, { f: filter });
      const lines = parseCsvRecords((await exportRecords(f.db, member, tenant, "person", { f: filter })).body.replace(/^﻿/, "")) as string[][];
      expect((await exportCount(f.db, member, tenant, "person", { f: filter })).total, filter).toBe(list.total);
      expect(lines.slice(1).map((line) => line[0]), filter).toEqual(list.rows.map((row) => row.name));
    }
    const donors = await listContacts(f.db, owner, tenant, { f: "kind~any_of~donor" });
    expect(donors.rows.map((row) => row.name).sort()).toEqual(["Bulk One", "Bulk Two"]);
    const file = parseCsvRecords((await exportRecords(f.db, owner, tenant, "person", { f: "kind~any_of~donor" })).body.replace(/^﻿/, "")) as string[][];
    const column = file[0].indexOf("Kind of person");
    expect(file.slice(1).map((line) => line[column])).toEqual(["Donor", "Donor"]);
  });

  it("reads the import's words back in the list's own order", async () => {
    const { rows } = await f.admin.query("select public.crm_import_kinds('donor; visitor, Member') as kinds, public.crm_import_kinds('friend') as unknown");
    expect(rows[0]).toEqual({ kinds: ["member", "visitor", "donor"], unknown: null });
  });

  it("imports the column, fills only an empty one, and takes it back on rollback", async () => {
    const labelled = await person("Labelled Before", { email: "labelled@example.invalid", kinds: ["visitor"] });
    const bare = await person("Bare Before", { email: "bare@example.invalid" });
    const csv = ["Name,Email,Kind of person", "Imported New,new@example.invalid,\"Member, Donor\"", "Labelled Before,labelled@example.invalid,Member",
      "Bare Before,bare@example.invalid,visitor",
      // Odd white space around the words (a non-breaking space, a tab, a line break), as spreadsheets produce it.
      "Odd Spaces,odd@example.invalid,\"Member,\u00a0Donor,\tvisitor\n\"", "Wrong Word,wrong@example.invalid,Elder"].join("\n");
    let current = await createImport(f.db, owner, tenant, { entity: "person", clientKey: randomUUID(), fileName: "kinds.csv", csv });
    current = await updateImport(f.db, owner, tenant, current.id, { onMatch: "fill", version: current.version });
    await previewImport(f.db, owner, tenant, current.id, { version: current.version });
    const result = await commitImport(f.db, owner, tenant, current.id);
    expect(result.stats).toMatchObject({ created: 2, updated: 1, skipped: 1, failed: 1 });
    const odd = (await listContacts(f.db, owner, tenant, { q: "odd@example.invalid" })).rows[0];
    expect(odd.kinds).toEqual(["member", "visitor", "donor"]);
    const added = (await listContacts(f.db, owner, tenant, { q: "new@example.invalid" })).rows[0];
    expect(added.kinds).toEqual(["member", "donor"]);
    expect(await history(added.id)).toMatchObject([{ added: ["member", "donor"] }]);
    expect([await kindsOf(labelled.id), await kindsOf(bare.id)]).toEqual([["visitor"], ["visitor"]]);
    expect(await rollbackImport(f.db, owner, tenant, current.id)).toMatchObject({ result: { removed: 2, reverted: 1 } });
    expect([await kindsOf(labelled.id), await kindsOf(bare.id)]).toEqual([["visitor"], []]);
  });

  it("keeps both people's kinds on a merge and clears them on erasure", async () => {
    const kept = await person("Merge Kept", { kinds: ["visitor"] }), source = await person("Merge Source", { kinds: ["donor", "member"] });
    const lines = () => f.admin.query("select count(*)::int as named from audit_logs where action = 'contact.kinds_update' and target_id = any($1::text[])", [[kept.id, source.id]]);
    await mergeContacts(f.db, owner, tenant, kept.id, { sourceId: source.id, targetVersion: kept.version, sourceVersion: source.version });
    expect(await kindsOf(kept.id)).toEqual(["member", "visitor", "donor"]);
    await eraseContact(f.db, owner, tenant, kept.id);
    // Read past row security, which hides erased and merged records: nothing left of either record carries a kind.
    await f.admin.query("RESET ROLE");
    const { rows } = await f.admin.query("select count(*)::int as labelled from contacts where (id = any($1::uuid[]) or erased_at is not null) and kinds <> '{}'", [[kept.id, source.id]]);
    expect(rows).toEqual([{ labelled: 0 }]);
    // The history lines go with the erased person, like the rest of their history.
    expect((await lines()).rows).toEqual([{ named: 0 }]);
  });
});
