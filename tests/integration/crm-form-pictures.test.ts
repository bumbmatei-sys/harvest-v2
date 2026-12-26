import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET } from "../../src/app/api/f/[slug]/route";
import { changeMemberAccess } from "../../src/server/access";
import { transitionCrmForm } from "../../src/server/crm-form-publication";
import { crmFormPicture } from "../../src/server/crm-form-picture";
import { createCrmForm, getCrmForm, saveCrmForm } from "../../src/server/crm-forms";
import { testDatabase } from "../database";
import { seedPeople } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => f.db }));
// A form's own logo and cover: chosen by someone who may open the file, served only for the version being served. Synthetic records only.
let f: Awaited<ReturnType<typeof testDatabase>>, people: Awaited<ReturnType<typeof seedPeople>>;

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "form-pictures");
  vi.stubEnv("HARVEST_CRM_FORMS", "synthetic");
  vi.stubEnv("HARVEST_CRM_FORMS_TEST_KEY", "37".repeat(32));
  vi.stubEnv("DATABASE_URL", f.appURL);
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

async function picture(owner: string, mime = "image/png") {
  const id = randomUUID();
  await f.admin.query("insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility) values ($1,$2,$3,$4,'Picture',$5,10,$6,'ready','private')",
    [id, people.tenant, owner, `workspaces/${people.tenant}/files/${id}`, mime, "a".repeat(64)]);
  return id;
}

it("serves a published form's own pictures, and only them", async () => {
  const { owner, admin, tenant } = people;
  const made = await createCrmForm(f.db, owner, tenant, { template: "visitor", destination: { type: "people" } });
  const read = async () => (await getCrmForm(f.db, owner, tenant, made.id)).definition;
  const save = async (actor: string, change: Record<string, unknown>) => {
    const definition = await read();
    return saveCrmForm(f.db, actor, tenant, made.id, { definition: { ...definition, ...change }, revision: definition.revision });
  };
  const logo = await picture(owner), cover = await picture(owner), secret = await picture(owner), document = await picture(owner, "application/pdf");
  await expect(save(owner, { logoFileId: document })).rejects.toMatchObject({ status: 400 });
  await expect(save(owner, { logoFileId: randomUUID() })).rejects.toMatchObject({ status: 400 });
  await save(owner, { logoFileId: logo, coverFileId: cover });

  // Someone who may edit forms but not open Files keeps what is there and adds only their own.
  await changeMemberAccess(f.db, owner, tenant, { userId: admin, role: "collaborator", grants: { crm: "manage" } });
  await expect(save(admin, { logoFileId: secret })).rejects.toMatchObject({ status: 400 });
  await save(admin, { title: "Synthetic door card" });
  await save(admin, { logoFileId: await picture(admin) });
  await save(owner, { logoFileId: logo });

  const slug = "picture-door-card";
  expect(await crmFormPicture(f.db, slug, "logo")).toBeNull();
  await transitionCrmForm(f.db, owner, tenant, made.id, { action: "publish", slug, revision: (await read()).revision });
  expect(await crmFormPicture(f.db, slug, "logo")).toMatchObject({ key: `workspaces/${tenant}/files/${logo}`, mime: "image/png" });
  expect(await crmFormPicture(f.db, slug, "cover")).toMatchObject({ key: `workspaces/${tenant}/files/${cover}` });
  const manifest = await (await GET(new Request(`http://localhost:3000/f/${slug}`, { headers: { "x-forwarded-for": "198.51.100.7" } }), { params: Promise.resolve({ slug }) })).json();
  expect(manifest).toMatchObject({ logoUrl: `/api/f/${slug}?picture=logo`, coverUrl: `/api/f/${slug}?picture=cover`, ownLogo: true });
  expect(JSON.stringify(manifest)).not.toContain(logo);
  // A saved draft changes nothing for visitors until it is published.
  await save(owner, { coverFileId: secret });
  expect(await crmFormPicture(f.db, slug, "cover")).toMatchObject({ key: `workspaces/${tenant}/files/${cover}` });
  await transitionCrmForm(f.db, owner, tenant, made.id, { action: "retire" });
  expect(await crmFormPicture(f.db, slug, "logo")).toBeNull();
});
