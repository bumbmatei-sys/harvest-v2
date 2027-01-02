import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact, eraseContact, getContact } from "../../src/server/contacts";
import { mergeContacts } from "../../src/server/crm-merge";
import { createTask } from "../../src/server/crm-tasks";
import { createTaskProject } from "../../src/server/task-projects";
import * as schema from "../../src/db/schema";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";
import { testDatabase } from "../database";

// A person with a task inside a task project can be erased and merged, whether or not the database owner is bound by row rules.
describe.each([["an owner bound by row rules", true], ["an owner that bypasses them", false]] as const)("%s", (_name, restricted) => {
  let f: Awaited<ReturnType<typeof testDatabase>>;
  const owner = "task-owner", other = "other-owner";
  let tenant: string, second: string;
  beforeAll(async () => {
    f = await testDatabase({ migrationOwner: restricted });
    await f.db.insert(schema.users).values([owner, other].map((id) => ({ id, name: id, email: `${id}@example.test` })));
    tenant = (await createLegacyWorkspace(f.db, owner, "Task ministry")).tenantId;
    second = (await createLegacyWorkspace(f.db, other, "Other ministry")).tenantId;
  });
  afterAll(async () => { await f?.close(); });

  async function personWithTask(user: string, ministry: string, name: string) {
    const person = await createContact(f.db, user, ministry, { name, email: `${name.toLowerCase().replace(/ /g, ".")}@example.test` });
    const project = await createTaskProject(f.db, user, ministry, { name: `${name} work` });
    const task = await createTask(f.db, user, ministry, { title: `Call ${name}`, contactId: person.id, projectId: project.id });
    return { person, project, task: task.id };
  }
  const row = async (id: string) => (await f.admin.query("select contact_id, project_id, campaign_id from crm_tasks where id = $1", [id])).rows[0];

  it("erases the person; their task stays in its project and nobody else's task changes", async () => {
    const gone = await personWithTask(owner, tenant, "Gone Person"), kept = await personWithTask(owner, tenant, "Kept Person"), far = await personWithTask(other, second, "Far Person");
    await eraseContact(f.db, owner, tenant, gone.person.id);
    expect(await row(gone.task)).toEqual({ contact_id: null, project_id: gone.project.id, campaign_id: null });
    expect(await row(kept.task)).toEqual({ contact_id: kept.person.id, project_id: kept.project.id, campaign_id: null });
    expect(await row(far.task)).toEqual({ contact_id: far.person.id, project_id: far.project.id, campaign_id: null });
  });

  it("merges two people in either direction; the task follows the person who stays", async () => {
    for (const [targetName, sourceName, taskHolder] of [["First Keep", "First Fold", "source"], ["Second Keep", "Second Fold", "target"]] as const) {
      const target = taskHolder === "target" ? await personWithTask(owner, tenant, targetName) : { person: await createContact(f.db, owner, tenant, { name: targetName }) };
      const source = taskHolder === "source" ? await personWithTask(owner, tenant, sourceName) : { person: await createContact(f.db, owner, tenant, { name: sourceName }) };
      const held = (taskHolder === "source" ? source : target) as Awaited<ReturnType<typeof personWithTask>>;
      const a = await getContact(f.db, owner, tenant, target.person.id), b = await getContact(f.db, owner, tenant, source.person.id);
      await mergeContacts(f.db, owner, tenant, a.id, { sourceId: b.id, targetVersion: a.version, sourceVersion: b.version });
      expect(await row(held.task)).toEqual({ contact_id: a.id, project_id: held.project.id, campaign_id: null });
    }
  });

  it("still refuses a task that is moved to a project that is not there", async () => {
    const mine = await personWithTask(owner, tenant, "Moved Person"), far = await personWithTask(other, second, "Elsewhere Person");
    await expect(f.admin.query("update crm_tasks set project_id = $2 where id = $1", [mine.task, far.project.id])).rejects.toThrow();
  });
});
