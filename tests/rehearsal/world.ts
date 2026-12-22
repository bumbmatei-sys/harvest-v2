// The U01 rehearsal world: synthetic data only (example.invalid addresses, invented names), on a local PostgreSQL 16 database with every migration
// applied and the restricted app role. It reuses the demo ministry seed and the app's own services, so permissions, row-level security and audits
// apply as in real use. Nothing is sent: files go to the loopback storage mock and sign-in codes to a mock.
import { createHash } from "node:crypto";
import { users } from "../../src/db/schema";
import { fileKey } from "../../src/lib/files";
import type { Database } from "../../src/db/request";
import { changeMemberAccess } from "../../src/server/access";
import { createContact, recordConsent } from "../../src/server/contacts";
import { createRightsRequest } from "../../src/server/crm-rights-requests";
import { createUpload, confirmUpload } from "../../src/server/files/service";
import { writeNote } from "../../src/server/personal-notes";
import { writePrayer } from "../../src/server/personal-prayers";
import { writeReminder } from "../../src/server/personal-reminders";
import { putMember } from "../../src/server/workspaces";
import type { StorageAdapter } from "../../src/server/storage/adapter";
import { seedDemoMinistry, type DemoSummary } from "../../scripts/demo-ministry-data";

export const email = (user: string) => `${user}@example.invalid`;
export const people = {
  owner: "u01-owner", coOwner: "u01-co-owner", admin: "u01-admin", member: "u01-member", viewer: "u01-viewer",
  collaborator: "u01-collaborator", outsider: "u01-non-member", both: "u01-both-ministries",
  otherOwner: "u01-other-owner", leaver: "u01-leaver", deleter: "u01-deleter",
} as const;
/** Values that must never appear in readable form anywhere in the database, and must be gone after erasure. */
export const sentinel = {
  name: "Zephyrine Quillfeather", email: "zephyrine.quillfeather@example.invalid", phone: "+15550100477",
};

export type World = {
  a: DemoSummary; b: DemoSummary; sentinelContact: string; withdrawnContact: string; grantedContact: string;
  contacts: { a: number; b: number }; files: { key: string; id: string; body: Buffer }[]; rightsRequest: string;
};

export async function seedWorld(db: Database, admin: { query(text: string, values?: unknown[]): Promise<unknown> }, storage: StorageAdapter, bulk = 920): Promise<World> {
  await db.insert(users).values(Object.values(people).map((id) => ({ id, name: id.replace("u01-", "U01 "), email: email(id), emailVerified: true })));
  const a = await seedDemoMinistry(db, people.owner, { admin, ministry: { name: "U01 Rehearsal Church", audience: "church" } });
  const b = await seedDemoMinistry(db, people.otherOwner, { admin, ministry: { name: "U01 Rehearsal Missions", audience: "evangelist_missionary" } });

  for (const [user, role] of [[people.coOwner, "owner"], [people.admin, "admin"], [people.member, "member"], [people.viewer, "viewer"],
    [people.collaborator, "viewer"], [people.both, "member"], [people.leaver, "member"], [people.deleter, "member"]] as const) {
    await putMember(db, people.owner, a.tenantId, email(user), role);
  }
  await putMember(db, people.otherOwner, b.tenantId, email(people.both), "member");
  await changeMemberAccess(db, people.owner, a.tenantId, { userId: people.collaborator, role: "collaborator", grants: { crm: "view" } });

  // Bring the two ministries to about 1,000 people in total, each with a sealed email address.
  const perTenant = { a: Math.round(bulk * 0.7), b: bulk - Math.round(bulk * 0.7) };
  for (const [key, owner, tenant] of [["a", people.owner, a.tenantId], ["b", people.otherOwner, b.tenantId]] as const) {
    for (let i = 0; i < perTenant[key]; i++) {
      await createContact(db, owner, tenant, { name: `Synthetic ${key.toUpperCase()} person ${i}`, email: `bulk-${key}-${i}@example.invalid` });
    }
  }

  const consent = (status: "granted" | "withdrawn", contactId: string, minute: number) => recordConsent(db, people.owner, a.tenantId, contactId, {
    status, purpose: "newsletter", channel: "email", noticeVersion: "notice-v1", source: "U01 rehearsal", evidence: "Synthetic evidence.",
    occurredAt: new Date(Date.UTC(2026, 0, 1, 9, minute)).toISOString(),
  });
  const sentinelContact = (await createContact(db, people.owner, a.tenantId, { name: sentinel.name, email: sentinel.email, phone: sentinel.phone })).id;
  await consent("granted", sentinelContact, 0);
  const withdrawnContact = (await createContact(db, people.owner, a.tenantId, { name: "Synthetic withdrawer", email: "withdrawer@example.invalid" })).id;
  await consent("granted", withdrawnContact, 1);
  await consent("withdrawn", withdrawnContact, 2);
  const grantedContact = (await createContact(db, people.owner, a.tenantId, { name: "Synthetic keeper", email: "keeper@example.invalid" })).id;
  await consent("granted", grantedContact, 3);

  const rightsRequest = (await createRightsRequest(db, people.owner, a.tenantId, { kind: "access", contactId: sentinelContact })).id;

  await writeNote(db, people.member, { action: "note", title: "Private note", body: "Only this member may read this." });
  await writePrayer(db, people.member, { action: "create", title: "Private prayer", body: "Only this member may read this." });
  await writeReminder(db, people.member, { action: "create", title: "Private reminder", dueOn: "2026-12-31" });
  await writeNote(db, people.deleter, { action: "note", title: "Deleted with account", body: "Gone after account deletion." });

  const files: World["files"] = [];
  for (let i = 0; i < 3; i++) {
    const body = Buffer.from(`Synthetic rehearsal file ${i}\n`);
    const grant = await createUpload(db, storage, people.owner, a.tenantId, { name: `u01-${i}.txt`, mime: "text/plain", size: body.length,
      checksum: createHash("sha256").update(body).digest("hex"), visibility: "private" });
    const put = await fetch(grant.upload.url, { method: "PUT", headers: grant.upload.headers, body });
    if (put.status !== 200) throw new Error("U01_UPLOAD_FAILED");
    await confirmUpload(db, storage, people.owner, a.tenantId, grant.file.id);
    const key = fileKey(a.tenantId, grant.file.id);
    files.push({ key, id: grant.file.id, body });
  }

  return { a, b, sentinelContact, withdrawnContact, grantedContact, contacts: { a: perTenant.a, b: perTenant.b }, files, rightsRequest };
}
