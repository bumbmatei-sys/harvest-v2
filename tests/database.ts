import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import type EmbeddedPostgres from "embedded-postgres";
import { Pool, escapeLiteral } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import * as schema from "../src/db/schema";
import migrationJournal from "../drizzle/meta/_journal.json";

export const migrationCount = migrationJournal.entries.length;
// The journal index just before the migration whose tag ends with `suffix`, so a seed hook survives a renumber.
function entryBefore(suffix: string) {
  const at = migrationJournal.entries.findIndex((entry) => entry.tag.endsWith(suffix));
  if (at < 1) throw new Error(`No migration ending in ${suffix}`);
  return migrationJournal.entries[at - 1].idx;
}

type TemplateEntry = {
  adminURL: string;
  templateName: string;
  ownerRole: string;
};

const templateCache = new Map<string, Promise<TemplateEntry>>();
let beforeExitRegistered = false;

function registerTemplateCleanup() {
  if (beforeExitRegistered) return;
  beforeExitRegistered = true;
  process.once("beforeExit", () => {
    void cleanupTestDatabaseTemplates();
  });
}

async function ensureClusterRoles(root: Pool) {
  // Roles are cluster-wide and provisioned outside the migrations; the worker role must exist before 0044 so its grants apply.
  await root.query("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='harvest_worker') THEN CREATE ROLE harvest_worker NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
  await root.query("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='harvest_app') THEN CREATE ROLE harvest_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
}

function ensureTemplateDatabase(adminURL: string): Promise<TemplateEntry> {
  const existing = templateCache.get(adminURL);
  if (existing) return existing;
  registerTemplateCleanup();
  const promise = (async (): Promise<TemplateEntry> => {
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
      templateCache.delete(adminURL);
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
  })();
  templateCache.set(adminURL, promise);
  return promise;
}

export async function cleanupTestDatabaseTemplates(targetAdminURL?: string): Promise<void> {
  const entries = targetAdminURL
    ? (templateCache.has(targetAdminURL) ? [[targetAdminURL, templateCache.get(targetAdminURL)!] as const] : [])
    : Array.from(templateCache.entries());
  for (const [key, promise] of entries) {
    templateCache.delete(key);
    let entry: TemplateEntry | undefined;
    try {
      entry = await promise;
    } catch {
      continue;
    }
    const root = new Pool({ connectionString: entry.adminURL, max: 1 });
    try {
      await root.query(`ALTER DATABASE ${entry.templateName} IS_TEMPLATE false`).catch(() => {});
      await root.query(`DROP DATABASE IF EXISTS ${entry.templateName} WITH (FORCE)`);
      await root.query(`DROP ROLE IF EXISTS ${entry.ownerRole}`);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "ECONNREFUSED" && code !== "3D000") {
        console.warn(`test database template cleanup: failed to drop ${entry.templateName} (${code ?? "unknown"})`);
      }
    } finally {
      await root.end().catch(() => {});
    }
  }
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No local test port available");
  const port = address.port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}
export async function testDatabase(options: { migrationOwner?: boolean; beforeDueDateMigration?: (admin: Pool) => Promise<void>; beforeReadingPlanDesignMigration?: (admin: Pool) => Promise<void>; beforeCourseStructureMigration?: (admin: Pool) => Promise<void>; beforeCommunityShelfMigration?: (admin: Pool) => Promise<void>; beforeCrmLeftoversMigration?: (admin: Pool) => Promise<void>; beforeOfficeMigration?: (admin: Pool) => Promise<void>; beforeOfficeFilesMigration?: (admin: Pool) => Promise<void>; beforeCrmFormsMigration?: (admin: Pool) => Promise<void>; beforeCrmFormProvenanceMigration?: (admin: Pool) => Promise<void>; beforeNewsletterSignupFormsMigration?: (admin: Pool) => Promise<void>; beforeCrmReportsFollowupsMigration?: (admin: Pool) => Promise<void>; beforeChatMigration?: (admin: Pool) => Promise<void>; beforeNewsletterMigration?: (admin: Pool) => Promise<void>; beforeNewsletterNl02Migration?: (admin: Pool) => Promise<void>; beforeHc15Migration?: (admin: Pool) => Promise<void>; beforeHc14Migration?: (admin: Pool) => Promise<void>; beforeHc06bMigration?: (admin: Pool) => Promise<void>; beforeUserProfilesMigration?: (admin: Pool) => Promise<void>; beforeCommunityApplicationsMigration?: (admin: Pool) => Promise<void>; beforeHc06aMigration?: (admin: Pool) => Promise<void>; beforeFilesMigration?: (admin: Pool) => Promise<void>; beforeShellMigration?: (admin: Pool) => Promise<void>; beforeFollowupMigration?: (admin: Pool) => Promise<void>; beforeCrmMigration?: (admin: Pool) => Promise<void>; beforeCrm03Migration?: (admin: Pool) => Promise<void>; beforeCrm04Migration?: (admin: Pool) => Promise<void>; beforeCrm05Migration?: (admin: Pool) => Promise<void>; beforeCampaignMigration?: (admin: Pool) => Promise<void>; beforeCrm06Migration?: (admin: Pool) => Promise<void>; beforeCrm07Migration?: (admin: Pool) => Promise<void>; beforeHc02Migration?: (admin: Pool) => Promise<void>; beforeHc03Migration?: (admin: Pool) => Promise<void>; beforeAdsRulesFlagOnlyMigration?: (admin: Pool) => Promise<void>; beforeCommunityAddressLockMigration?: (admin: Pool) => Promise<void>; beforeCourseProgressMigration?: (admin: Pool) => Promise<void>; beforeCrmInactivityMigration?: (admin: Pool) => Promise<void>; beforeThemesMigration?: (admin: Pool) => Promise<void>; beforeCrmEncryptionMigration?: (admin: Pool) => Promise<void>; beforeMinistryDetailsMigration?: (admin: Pool) => Promise<void>; beforeCampaignSpendMigration?: (admin: Pool) => Promise<void>; beforeSharedTasksMigration?: (admin: Pool) => Promise<void>; beforeTaskProjectsMigration?: (admin: Pool) => Promise<void>; beforeCommunityMemberCountsMigration?: (admin: Pool) => Promise<void>; beforeDeletionGuardMigration?: (admin: Pool) => Promise<void>; beforeChurchDetailsMigration?: (admin: Pool) => Promise<void>; beforePublicAddressesMigration?: (admin: Pool) => Promise<void>; beforePersonalWelcomeMigration?: (admin: Pool) => Promise<void> } = {}) {
  let embedded: EmbeddedPostgres | undefined;
  let stoppingEmbedded = false;
  const poolErrors: Error[] = [];
  function observePool(pool: Pool) {
    // pg can emit an idle-client shutdown error after Pool.end resolves. Handle
    // that expected local shutdown without serializing the client's credentials.
    pool.on("error", (error) => {
      const rawCode = (error as { code?: unknown }).code;
      const code = typeof rawCode === "string" && /^[A-Z0-9]{5}$/.test(rawCode) ? rawCode : "unknown";
      if (stoppingEmbedded && code === "57P01") return;
      poolErrors.push(new Error(`Unexpected test database pool error (${code})`));
    });
    return pool;
  }
  let adminURL = process.env.TEST_DATABASE_URL;
  if (adminURL) {
    const url = new URL(adminURL);
    if (!["localhost", "127.0.0.1"].includes(url.hostname) || !url.pathname.startsWith("/harvest_test")) throw new Error("Tests require an explicit local harvest_test database.");
  } else {
    const port = await freePort();
    const password = randomBytes(24).toString("hex");
    const { default: EmbeddedPostgresCtor } = await import("embedded-postgres");
    embedded = new EmbeddedPostgresCtor({ databaseDir: join(await mkdtemp(join(tmpdir(), "harvest-pg-")), "data"), port, user: "postgres", password,
      persistent: false, autoRehydrateSymlinks: true, onLog: () => {}, onError: () => {} });
    await embedded.initialise(); await embedded.start();
    adminURL = `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`;
  }
  const hasBeforeHook = Object.entries(options).some(([key, value]) => key.startsWith("before") && value !== undefined);
  const useTemplate = Boolean(process.env.TEST_DATABASE_URL)
    && process.env.HARVEST_TEST_NO_TEMPLATE !== "1"
    && !hasBeforeHook
    && (options.migrationOwner ?? true);

  const root = observePool(new Pool({ connectionString: adminURL, max: 1 }));
  const name = `harvest_test_${randomBytes(8).toString("hex")}`;
  let migrationOwner: string | null = null;
  let admin: Pool;
  const url = new URL(adminURL); url.pathname = `/${name}`;

  if (useTemplate) {
    const template = await ensureTemplateDatabase(adminURL);
    migrationOwner = template.ownerRole;
    await root.query(`CREATE DATABASE ${name} TEMPLATE ${template.templateName} OWNER ${migrationOwner}`);
    admin = observePool(new Pool({ connectionString: url.toString(), max: 1, idleTimeoutMillis: 10_000 }));
  } else {
    await ensureClusterRoles(root);
    // Restricted by default: migrations run as a non-superuser owner, as on staging and production, so row security applies to definer functions.
    // A superuser owner hid three faults (U01-01). `migrationOwner: false` is only for fixtures that write rows a guard trigger reserves for the
    // function owner; tests/unit/restricted-owner-default.test.ts lists them.
    migrationOwner = (options.migrationOwner ?? true) ? `hc06b_owner_${randomBytes(8).toString("hex")}` : null;
    if (migrationOwner) {
      await root.query(`CREATE ROLE ${migrationOwner} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`);
      await root.query("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='harvest_app') THEN CREATE ROLE harvest_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS; END IF; END $$");
    }
    await root.query(`CREATE DATABASE ${name}${migrationOwner ? ` OWNER ${migrationOwner}` : ""}`);
    // Never closed while idle: SET ROLE lives on the connection, and copying the migrations for a seeded run takes longer than the pool's ten seconds.
    admin = observePool(new Pool({ connectionString: url.toString(), max: 1, idleTimeoutMillis: 0 }));
    if (migrationOwner) await admin.query(`SET ROLE ${migrationOwner}`);
    for (const [lastIndex, seed] of [[3, options.beforeFilesMigration], [4, options.beforeShellMigration], [7, options.beforeFollowupMigration], [10, options.beforeCrmMigration], [12, options.beforeCrm03Migration], [14, options.beforeCrm04Migration], [17, options.beforeCrm05Migration], [20, options.beforeCampaignMigration], [21, options.beforeCrm06Migration], [23, options.beforeCrm07Migration], [25, options.beforeHc02Migration], [26, options.beforeHc03Migration], [30, options.beforeHc06aMigration], [31, options.beforeHc06bMigration], [33, options.beforeUserProfilesMigration], [36, options.beforeCommunityApplicationsMigration], [50, options.beforeHc14Migration], [53, options.beforeHc15Migration], [55, options.beforeNewsletterMigration], [56, options.beforeChatMigration], [59, options.beforeNewsletterNl02Migration], [73, options.beforeCrmLeftoversMigration], [74, options.beforeOfficeMigration], [75, options.beforeCrmFormsMigration], [77, options.beforeOfficeFilesMigration], [78, options.beforeCrmFormProvenanceMigration], [86, options.beforeNewsletterSignupFormsMigration], [88, options.beforeCrmReportsFollowupsMigration], [122, options.beforeCommunityShelfMigration], [124, options.beforeAdsRulesFlagOnlyMigration], [127, options.beforeCommunityAddressLockMigration], [129, options.beforeCourseStructureMigration], [130, options.beforeCourseProgressMigration], [entryBefore("_crm_inactivity_review"), options.beforeCrmInactivityMigration], [172, options.beforeThemesMigration], [entryBefore("_crm_contact_encryption"), options.beforeCrmEncryptionMigration], [entryBefore("_task_projects"), options.beforeTaskProjectsMigration], [entryBefore("_campaign_shared_tasks"), options.beforeSharedTasksMigration], [entryBefore("_campaign_spend_ledger"), options.beforeCampaignSpendMigration], [entryBefore("_ministry_details_handle"), options.beforeMinistryDetailsMigration], [entryBefore("_community_member_counts"), options.beforeCommunityMemberCountsMigration], [entryBefore("_deletion_write_guard"), options.beforeDeletionGuardMigration], [entryBefore("_church_details"), options.beforeChurchDetailsMigration], [entryBefore("_public_addresses"), options.beforePublicAddressesMigration], [entryBefore("_reading_plans_design"), options.beforeReadingPlanDesignMigration], [entryBefore("_personal_welcome"), options.beforePersonalWelcomeMigration], [entryBefore("_campaign_due_dates"), options.beforeDueDateMigration]] as const) {
      if (!seed) continue;
      const mainFolder = await mkdtemp(join(tmpdir(), "harvest-main-migrations-"));
      try {
        await cp("drizzle", mainFolder, { recursive: true });
        const journalPath = join(mainFolder, "meta/_journal.json");
        const journal = JSON.parse(await readFile(journalPath, "utf8"));
        journal.entries = journal.entries.filter((entry: { idx: number }) => entry.idx <= lastIndex);
        await writeFile(journalPath, JSON.stringify(journal));
        await migrate(drizzle(admin), { migrationsFolder: mainFolder });
        if (migrationOwner) await admin.query("RESET ROLE");
        await seed(admin);
        if (migrationOwner) await admin.query(`SET ROLE ${migrationOwner}`);
      } finally { await rm(mainFolder, { recursive: true, force: true }); }
    }
    await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
    // Applying the same migrations twice must be a no-op.
    await migrate(drizzle(admin), { migrationsFolder: "drizzle" });
    if (migrationOwner) await admin.query("RESET ROLE");
    // Setup is over and no role is held any more: let the idle connection close again, so a test can copy this database as a template.
    admin.options.idleTimeoutMillis = 10_000;
  }
  const appPassword = randomBytes(24).toString("hex");
  // harvest_app and harvest_worker are cluster-wide roles, so every testDatabase() re-passwords them. On a shared server
  // (CI sets TEST_DATABASE_URL) an earlier fixture's pools then fail with 28P01 on their next new connection, and two
  // setups at once can fail with "tuple concurrently updated". Use one live fixture per file, or close one before the next.
  await admin.query(`ALTER ROLE harvest_app LOGIN PASSWORD ${escapeLiteral(appPassword)}`);
  url.username = "harvest_app"; url.password = appPassword;
  // max:1 guarantees physical backend reuse, rather than merely hoping a pool reuses it.
  const pool = observePool(new Pool({ connectionString: url.toString(), max: 1 }));
  const db = drizzle(pool, { schema });
  const appURL = url.toString();
  // The background-worker login: EXECUTE on the six worker functions only (0044), no table privileges.
  const workerPassword = randomBytes(24).toString("hex");
  await admin.query(`ALTER ROLE harvest_worker LOGIN PASSWORD ${escapeLiteral(workerPassword)}`);
  url.username = "harvest_worker"; url.password = workerPassword;
  const workerURL = url.toString();
  const workerPool = observePool(new Pool({ connectionString: workerURL, max: 1 }));
  return { db, pool, workerPool, admin, migrationOwner, appURL, workerURL, async close() {
    await pool.end(); await workerPool.end(); await admin.end();
    // Best effort: the database is throwaway, and when the runner's teardown signal has already stopped the embedded server (the e2e server's shutdown) these connections are refused.
    try {
      await root.query(`DROP DATABASE ${name}`);
      if (migrationOwner && !useTemplate) await root.query(`DROP ROLE ${migrationOwner}`);
      await root.end();
    } catch (error) { if ((error as { code?: string }).code !== "ECONNREFUSED") throw error; console.warn("test database teardown: the embedded server was already stopped, so the throwaway database was not dropped"); }
    stoppingEmbedded = true; await embedded?.stop();
    if (poolErrors.length) throw new AggregateError(poolErrors, "Test database pool failed");
  } };
}
