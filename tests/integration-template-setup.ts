import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

export type TemplateDatabaseMeta = {
  adminURL: string;
  templateName: string;
  ownerRole: string;
};

export async function ensureClusterRoles(root: Pool): Promise<void> {
  // Roles are cluster-wide and provisioned outside the migrations; the worker role must exist before 0044 so its grants apply.
  await root.query("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='harvest_worker') THEN CREATE ROLE harvest_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
  await root.query("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='harvest_app') THEN CREATE ROLE harvest_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
}

function validateLocalTestDatabaseURL(adminURL: string): void {
  const url = new URL(adminURL);
  if (!["localhost", "127.0.0.1"].includes(url.hostname) || !url.pathname.startsWith("/harvest_test")) {
    throw new Error("Tests require an explicit local harvest_test database.");
  }
}

export async function createTemplateDatabase(adminURL: string): Promise<TemplateDatabaseMeta> {
  validateLocalTestDatabaseURL(adminURL);
  const root = new Pool({ connectionString: adminURL, max: 1 });
  const templateName = `harvest_template_${process.pid}_${randomBytes(4).toString("hex")}`;
  const ownerRole = `hc06b_owner_${randomBytes(8).toString("hex")}`;
  let createdRole = false;
  let createdDb = false;
  try {
    await ensureClusterRoles(root);
    await root.query(`CREATE ROLE ${ownerRole} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`);
    createdRole = true;
    await root.query(`CREATE DATABASE ${templateName} OWNER ${ownerRole}`);
    createdDb = true;
    const url = new URL(adminURL);
    url.pathname = `/${templateName}`;
    const admin = new Pool({ connectionString: url.toString(), max: 1, idleTimeoutMillis: 0 });
    try {
      await admin.query(`SET ROLE ${ownerRole}`);
      await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
      // Applying the same migrations twice must be a no-op.
      await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
      await admin.query("RESET ROLE");
    } finally {
      await admin.end();
    }
    await root.query(`ALTER DATABASE ${templateName} IS_TEMPLATE true`);
    return { adminURL, templateName, ownerRole };
  } catch (error) {
    if (createdDb) {
      await root.query(`ALTER DATABASE ${templateName} IS_TEMPLATE false`).catch(() => {});
      await root.query(`DROP DATABASE IF EXISTS ${templateName} WITH (FORCE)`).catch(() => {});
    }
    if (createdRole) {
      await root.query(`DROP ROLE IF EXISTS ${ownerRole}`).catch(() => {});
    }
    throw error;
  } finally {
    await root.end().catch(() => {});
  }
}

export async function dropTemplateDatabase(meta: TemplateDatabaseMeta): Promise<void> {
  const root = new Pool({ connectionString: meta.adminURL, max: 1 });
  try {
    await root.query(`ALTER DATABASE ${meta.templateName} IS_TEMPLATE false`).catch(() => {});
    await root.query(`DROP DATABASE IF EXISTS ${meta.templateName} WITH (FORCE)`);
    await root.query(`DROP ROLE IF EXISTS ${meta.ownerRole}`);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== "ECONNREFUSED" && code !== "3D000") {
      console.warn(`test database template teardown: failed to drop ${meta.templateName} (${code ?? "unknown"})`);
    }
  } finally {
    await root.end().catch(() => {});
  }
}

export async function setup(): Promise<() => Promise<void>> {
  const adminURL = process.env.TEST_DATABASE_URL;
  if (!adminURL || process.env.HARVEST_TEST_NO_TEMPLATE === "1") {
    return async () => {};
  }
  const meta = await createTemplateDatabase(adminURL);
  let metaDir: string | undefined;
  try {
    metaDir = mkdtempSync(join(tmpdir(), "harvest-template-meta-"));
    const metaFile = join(metaDir, "template.json");
    writeFileSync(metaFile, JSON.stringify(meta), "utf8");
    process.env.HARVEST_TEST_TEMPLATE_FILE = metaFile;
  } catch (error) {
    if (metaDir) {
      rmSync(metaDir, { recursive: true, force: true });
    }
    await dropTemplateDatabase(meta);
    throw error;
  }
  const createdMetaDir = metaDir;

  return async () => {
    delete process.env.HARVEST_TEST_TEMPLATE_FILE;
    rmSync(createdMetaDir, { recursive: true, force: true });
    await dropTemplateDatabase(meta);
  };
}
