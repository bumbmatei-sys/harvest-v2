import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { saveOnboarding, skipOnboarding, updateAccountProfile } from "@/server/account-profile";
import { confirmEmailChange, requestEmailChange, type EmailChangeDeps } from "@/server/account-email";
import { removeAccountPhoto, setAccountPhoto } from "@/server/account-photo";
import { writeNote } from "@/server/personal-notes";
import { addPersonalPin } from "@/server/personal-pins";
import { savePersonalHome } from "@/server/personal-home";
import { writePrayer } from "@/server/personal-prayers";
import { writeReminder } from "@/server/personal-reminders";
import { updateProfile } from "@/server/profile";
import { withUser } from "@/server/tenancy";
import { testDatabase } from "../database";

// 0282. A write that overlaps the person's account deletion leaves nothing behind. The real deletion is held open while the write starts.
// Restricted migration owner, separate connections. Synthetic data only.
vi.mock("server-only", () => ({}));

let f: Awaited<ReturnType<typeof testDatabase>>;
/** Rows an account deleted before 0282 left behind, written past their keys: only the account and the row matter here. */
async function leftBehind(admin: Pool) {
  const session = await admin.connect();
  try {
    await session.query("insert into users(id,name,email) values ('race-old','','deleted-00000000-0000-0000-0000-000000000000@deleted.invalid'), ('race-living','Synthetic','race-living@example.invalid')");
    await session.query("set session_replication_role = replica");
    for (const user of ["race-old", "race-living"]) {
      await session.query("insert into email_change_requests(user_id, code_hash, attempts, sent_at, expires_at) values ($1, repeat('a',64), 0, now(), now() + interval '10 minutes')", [user]);
      await session.query("insert into community_view_presence(tenant_id, community_id, user_id, expires_at) values (gen_random_uuid(), gen_random_uuid(), $1, now())", [user]);
      await session.query("insert into community_member_invite_referrals(tenant_id, community_id, invitee_id, inviter_id) values (gen_random_uuid(), gen_random_uuid(), $1, 'race-inviter')", [user]);
    }
    await session.query("set session_replication_role = default");
  } finally { session.release(); }
}
let pool: Pool, many: Awaited<ReturnType<typeof testDatabase>>["db"];
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true, beforeDeletionGuardMigration: leftBehind });
  pool = new Pool({ connectionString: f.appURL, max: 8 });
  many = drizzle(pool, { schema }) as typeof many;
}, 240_000);
afterAll(async () => { await pool?.end(); await f?.close(); });

let serial = 0;
const deps = (codes: string[]): EmailChangeDeps => ({ hash: (email, code) => createHash("sha256").update(email + code).digest("hex"), send: async (_email, code) => { codes.push(code); }, notify: async () => undefined });
async function person() {
  const id = `race-person-${++serial}`;
  await f.admin.query("insert into users(id,name,email,email_verified) values ($1,'Synthetic person',$2,true)", [id, `${id}@example.invalid`]);
  return id;
}
const prayer = { action: "create", title: "Synthetic prayer" };

/** Each entry prepares what the write needs while the account lives, then returns the write. */
const writes: Record<string, (user: string) => Promise<() => Promise<unknown>>> = {
  "an email change confirmation": async (user) => {
    const codes: string[] = [], address = `${user}-new@example.invalid`;
    await requestEmailChange(many, user, new Date(), { email: address }, deps(codes));
    return () => confirmEmailChange(many, user, new Date(), null, { email: address, code: codes[0] }, deps(codes));
  },
  "an email change request": async (user) => () => requestEmailChange(many, user, new Date(), { email: `${user}-new@example.invalid` }, deps([])),
  "a second email change request": async (user) => {
    await requestEmailChange(many, user, new Date(), { email: `${user}-old@example.invalid` }, deps([]));
    return () => requestEmailChange(many, user, new Date(), { email: `${user}-new@example.invalid` }, deps([]), new Date(Date.now() + 120_000));
  },
  "a prayer": async (user) => () => writePrayer(many, user, prayer),
  "a reminder": async (user) => () => writeReminder(many, user, { action: "create", title: "Synthetic reminder", dueOn: "2026-12-01" }),
  "a note": async (user) => () => writeNote(many, user, { action: "note", title: "Synthetic note" }),
  "a note folder": async (user) => () => writeNote(many, user, { action: "folder", name: "Synthetic folder" }),
  "a pin": async (user) => {
    const made = await writePrayer(many, user, prayer) as { id: string };
    return () => addPersonalPin(many, user, { itemType: "prayer", itemId: made.id });
  },
  "a church follow": async (user) => {
    const tenant = randomUUID();
    await f.admin.query("insert into workspaces (tenant_id, name, created_by) values ($1, 'Synthetic church', $2)", [tenant, await person()]);
    // The app role has no direct insert here (a definer function follows); any insert goes through the same trigger.
    return () => f.admin.query("insert into church_follows (user_id, tenant_id) values ($1, $2)", [user, tenant]);
  },
  "a profile save": async (user) => () => updateAccountProfile(many, user, { name: "Returned name", locale: "en", cityRegion: "Town", country: null, bio: "Bio", timeZone: "UTC" }),
  "a first-run save": async (user) => () => saveOnboarding(many, user, { name: "Returned name", locale: "en", cityRegion: "Town", country: null, bio: "Bio", timeZone: "UTC" }),
  "a skipped first run": async (user) => () => skipOnboarding(many, user),
  "a home arrangement": async (user) => () => savePersonalHome(many, user, { favorites: ["bible"], collapsedGroups: [] }),
  "a language": async (user) => () => updateProfile(many, user, { locale: "en" }),
  "a photo": async (user) => {
    const bytes = await sharp({ create: { width: 256, height: 256, channels: 3, background: "#336699" } }).webp({ quality: 70 }).toBuffer();
    return () => setAccountPhoto(many, user, bytes);
  },
  "a removed photo": async (user) => () => removeAccountPhoto(many, user),
  "a sign-in": async (user) => () => withUser(many, user, (tx) => tx.execute(sql`insert into sessions (id, token, user_id, expires_at, created_at, updated_at) values (${randomUUID()}, ${randomUUID()}, ${user}, now() + interval '1 day', now(), now())`)),
};

const raw = ["a church follow", "a sign-in"];

async function nothingLeft(user: string) {
  const row = (await f.admin.query("select name, image, locale, email like 'deleted-%@deleted.invalid' as tombstone from users where id = $1", [user])).rows[0];
  expect(row).toEqual({ name: "", image: null, locale: null, tombstone: true });
  const left = [];
  for (const [t, col] of (await emptiedTables()).map((key) => key.split("."))) {
    const { n } = (await f.admin.query(`select count(*)::int as n from public.${t} where ${col} = $1`, [user])).rows[0];
    if (n) left.push(`${t}.${col}`);
  }
  expect(left).toEqual([]);
}
/** Every table.column account deletion empties, read from the functions themselves so a new table is checked without editing this list. */
async function emptiedTables() {
  const definition = (await f.admin.query(`select string_agg(pg_get_functiondef(p.oid), ' ') as d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('account_delete', 'serving_account_erase')`)).rows[0].d as string;
  return [...new Set([...definition.matchAll(/DELETE FROM public\.(\w+)(?: (\w))? WHERE (?:tenant_id = tenant AND )?(?:\2\.)?(\w+) = (?:p_)?actor\b/g)].map((match) => `${match[1]}.${match[3]}`)), "email_change_requests.user_id"];
}
const serverFault = (result: PromiseSettledResult<unknown>) => {
  if (result.status === "fulfilled") return null;
  let error = result.reason as { status?: number; code?: string; message?: string; cause?: unknown };
  if (error.status && error.status < 500) return null;
  while (error.cause) error = error.cause as typeof error;
  return `${error.code ?? ""} ${error.message ?? ""}`;
};

describe.each(Object.keys(writes))("%s during account deletion", (name) => {
  it("leaves nothing behind and does not deadlock", async () => {
    const user = await person(), write = await writes[name](user);
    const deletion = await pool.connect();
    let request: Promise<PromiseSettledResult<unknown>[]> | undefined;
    try {
      await deletion.query("begin");
      await deletion.query("select set_config('app.user_id', $1, true)", [user]);
      expect((await deletion.query("select public.account_delete('DELETE') as r")).rows[0].r.outcome).toBe("deleted");
      request = Promise.allSettled([write()]);
      await new Promise((resolve) => setTimeout(resolve, 700));
      await deletion.query("commit");
    } finally {
      await deletion.query("rollback").catch(() => undefined);
      deletion.release();
    }
    const [result] = await request;
    expect(serverFault(result)).toBeNull();
    // A person's own write says the account is gone; it never answers as if it had worked. (A raw insert is just skipped.)
    if (!raw.includes(name)) expect(result.status === "rejected" && (result.reason as { status?: number }).status).toBeGreaterThanOrEqual(400);
    await nothingLeft(user);
  });
});

it("removes what already deleted accounts had left, and nothing of the living", async () => {
  for (const [table, column] of [["email_change_requests", "user_id"], ["community_view_presence", "user_id"], ["community_member_invite_referrals", "invitee_id"]]) {
    expect((await f.admin.query(`select ${column} as who from ${table} where ${column} in ('race-old','race-living')`)).rows, table).toEqual([{ who: "race-living" }]);
  }
  expect((await f.admin.query("select 1 from pg_policies where policyname = 'deletion_backfill'")).rows).toEqual([]);
});

it("never deadlocks an address confirmation against a profile save", async () => {
  for (let round = 0; round < 12; round++) {
    const user = await person(), codes: string[] = [], address = `${user}-new@example.invalid`;
    await requestEmailChange(many, user, new Date(), { email: address }, deps(codes));
    const results = await Promise.allSettled([
      confirmEmailChange(many, user, new Date(), null, { email: address, code: codes[0] }, deps(codes)),
      new Promise((resolve) => setTimeout(resolve, round % 4)).then(() => updateAccountProfile(many, user, { name: "Synthetic name", locale: "en", cityRegion: null, country: null, bio: null, timeZone: null })),
      new Promise((resolve) => setTimeout(resolve, round % 3)).then(() => updateProfile(many, user, { locale: "en" })),
    ]);
    expect(results.flatMap((result) => serverFault(result) ?? []), `round ${round}`).toEqual([]);
  }
});

// An erase step must check the live token (account_erase_grants or account_erase_active()): the setting holds a random value, so a comparison
// with a fixed word never matches and the statement silently changes nothing.
it("has no policy that expects the erase setting to be a fixed word", async () => {
  const policies = (await f.admin.query("select tablename || ':' || policyname as k, coalesce(qual,'') || ' ' || coalesce(with_check,'') as body from pg_policies where schemaname = 'public'")).rows as { k: string; body: string }[];
  // The grant table's own policy is what ties a row to the token, so it is the one that compares the setting itself.
  const erasing = policies.filter(({ k, body }) => !k.startsWith("account_erase_grants:") && body.includes("'app.account_erase'"));
  expect(erasing.length).toBeGreaterThan(40);
  expect(erasing.filter(({ body }) => !/account_erase_grants|account_erase_active/.test(body)).map(({ k }) => k)).toEqual([]);
});

it("removes a pending address change with the account", async () => {
  const user = await person();
  await requestEmailChange(many, user, new Date(), { email: `${user}-new@example.invalid` }, deps([]));
  await withUser(many, user, (tx) => tx.execute(sql`select public.account_delete('DELETE')`));
  expect((await f.admin.query("select 1 from email_change_requests where user_id = $1", [user])).rows).toEqual([]);
});

it("skips only the deleted person in a bulk write", async () => {
  const [kept, gone, other] = [await person(), await person(), await person()];
  const deletion = await pool.connect();
  let bulk: Promise<unknown> | undefined;
  try {
    await deletion.query("begin");
    await deletion.query("select set_config('app.user_id', $1, true)", [gone]);
    await deletion.query("select public.account_delete('DELETE')");
    bulk = f.admin.query("insert into personal_reminders (user_id, title, due_on) select u, 'Synthetic', '2026-12-01' from unnest($1::text[]) u", [[kept, gone, other]]);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await deletion.query("commit");
  } finally {
    await deletion.query("rollback").catch(() => undefined);
    deletion.release();
  }
  await bulk;
  expect((await f.admin.query("select user_id from personal_reminders where user_id = any($1) order by user_id", [[kept, gone, other]])).rows.map((row) => row.user_id)).toEqual([kept, other].sort());
});

it("lets the detaching of a name pass, and keeps an unknown person's row failing on its key", async () => {
  const user = await person();
  await f.admin.query("insert into personal_reminders (user_id, title, due_on) values ($1, 'Synthetic', '2026-12-01')", [user]);
  await expect(f.admin.query("insert into personal_reminders (user_id, title, due_on) values ('race-nobody', 'Synthetic', '2026-12-01')")).rejects.toMatchObject({ code: "23503" });
});

// Tables with a person column that deletion does not empty, and why each needs no guard. A new table must be guarded or added here with a reason.
const unguarded: Record<string, string> = {
  // Harvest team second check (0405): written only for an active staff row, which deletion removes, and emptied by that removal.
  platform_authenticators: "emptied with the platform_staff row", platform_check_attempts: "emptied with the platform_staff row", platform_passkeys: "emptied with the platform_staff row",
  platform_invitations: "emptied with the inviter's platform_staff row", platform_recovery_codes: "emptied with the platform_staff row", platform_second_checks: "emptied with the platform_staff row and with the session",
  account_deletions: "the deletion's own record", account_erase_grants: "lives only inside the deletion's transaction",
  campaign_draft_assignments: "goes with the ministry membership", campaign_draft_invitations: "goes with the ministry membership", campaign_followup_team: "goes with the ministry membership",
  campaigns: "the ministry's record; the owner is a member", catalog_items: "the ministry's record; the author shows only with their own workspace_authors row, which deletion removes",
  church_referral_audit: "history kept, emptied by church_referral_account_erase",
  // No guard: a staff answer locks the report and then writes the notice, deletion locks the account and then removes the report, so a guard would deadlock them.
  help_notices: "goes with its report (on delete cascade), which deletion removes after waiting for the report's lock",
  church_referral_invites: "emptied by church_referral_account_erase", church_referral_liaisons: "goes with the ministry membership", church_referral_notices: "goes with the ministry membership",
  church_referral_secrets: "emptied by church_referral_account_erase", church_referrals: "history kept, emptied by church_referral_account_erase",
  community_challenge_members: "goes with the community membership", community_live_heartbeats: "goes with the community membership", community_member_invite_links: "goes with the community membership",
  community_moderation_actions: "history kept, the person detached", community_point_attendance: "goes with the community membership", community_points_hidden_members: "goes with the community membership",
  community_view_presence: "goes with the community membership", crm_contact_stars: "goes with the ministry membership", crm_tasks: "the ministry's record; the assignee is a member",
  event_checkin_actions: "goes with the event answer", giving_reminders: "goes with the ministry membership", home_layouts: "goes with the ministry membership",
  office_bookmarks: "goes with the ministry membership", office_browser_settings: "goes with the ministry membership", office_calendar_events: "goes with the mail connection",
  office_connect_attempts: "goes with the ministry membership", office_releases: "outlives the account until the provider confirms the disconnect, then removed", office_contact_references: "goes with the mail connection", office_thread_markers: "goes with the mail connection",
  opportunities: "the ministry's record; the owner is a member", recent_items: "goes with the ministry membership", social_calendar_feeds: "goes with the ministry membership",
  volunteer_assignments: "goes with the ministry membership", volunteer_availability: "goes with the ministry membership", volunteer_requests: "goes with the ministry membership",
  volunteers: "goes with the ministry membership", workspace_member_access: "goes with the ministry membership", workspace_ownership_offers: "history of the ministry's ownership",
};

it("guards every table account deletion empties, and every table with a person column is accounted for", async () => {
  const emptied = await emptiedTables();
  expect(emptied.length).toBeGreaterThan(45);
  const guards = new Set((await f.admin.query(`select c.relname || '.' || substr(g.tgname, length('a_account_present_insert_') + 1) as k from pg_trigger g join pg_class c on c.oid = g.tgrelid
    where g.tgname like 'a_account_present_insert_%'`)).rows.map((row) => row.k as string));
  expect(emptied.filter((key) => !guards.has(key)), "emptied by account_delete but not guarded").toEqual([]);
  const tables = (await f.admin.query(`select distinct c.relname as t from pg_class c join pg_attribute a on a.attrelid = c.oid and not a.attisdropped
    where c.relkind in ('r','p') and c.relnamespace = 'public'::regnamespace and a.attname ~ '(^|_)user_id$'`)).rows.map((row) => row.t as string);
  const guardedTables = new Set([...guards].map((key) => key.split(".")[0]));
  // Every cascade from the account row is dead (the row stays), so each needs a delete in account_delete or a reason here.
  const cascades = (await f.admin.query(`select distinct c.relname as t, a.attname as col from pg_constraint k join pg_class c on c.oid = k.conrelid
    join pg_attribute a on a.attrelid = c.oid and a.attnum = k.conkey[array_length(k.conkey, 1)]
    where k.contype = 'f' and k.confrelid = 'public.users'::regclass and k.confdeltype = 'c'`)).rows as { t: string; col: string }[];
  expect(cascades.filter(({ t, col }) => !emptied.includes(`${t}.${col}`) && !unguarded[t]).map(({ t, col }) => `${t}.${col}`)).toEqual([]);
  // The guard runs before any other BEFORE trigger of its table (they run in name order).
  const late = (await f.admin.query(`select c.relname || ':' || g.tgname as k from pg_trigger g join pg_class c on c.oid = g.tgrelid
    join pg_trigger o on o.tgrelid = g.tgrelid and not o.tgisinternal and o.tgname < g.tgname collate "C" and (o.tgtype & 2) = 2 and (o.tgtype & g.tgtype & 20) <> 0
    where g.tgname like 'a\\_account\\_%' and o.tgname not like 'a\\_account\\_%'`)).rows.map((row) => row.k as string);
  expect(late).toEqual([]);
  expect(tables.filter((table) => !guardedTables.has(table) && !unguarded[table]).sort(), "person column, neither guarded nor explained").toEqual([]);
});
