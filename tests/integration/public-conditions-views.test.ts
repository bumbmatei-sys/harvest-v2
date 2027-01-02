import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";

// 0447: functions read these tables through their view in schema `shown`, which holds the table's public condition. Two things would undo that unseen.
const tables = ["ministry_profiles", "ministry_profile_fields", "blog_settings", "blog_external_assets", "crm_form_addresses", "newsletter_signup_forms",
  "campaign_response_links", "bio_pages", "discover_listings", "workspace_authors", "workspaces", "workspace_invitations", "social_connections", "communities"];
let f: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => { f = await testDatabase({ migrationOwner: true }); }, 240_000);
afterAll(async () => { await f?.close(); });

describe("the views functions read", () => {
  it("have every column of their table (a column added later needs the view made again)", async () => {
    const columns = async (schema: string, name: string) => (await f.admin.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema=$1 and table_name=$2 order by ordinal_position", [schema, name])).rows.map((row) => row.column_name);
    for (const table of tables) expect(await columns("shown", `${table}_shown`), table).toEqual(await columns("public", table));
  });

  it("are what every function that runs as the owner reads (a new or replaced one reads the view, not the table)", async () => {
    const direct = (await f.admin.query<{ name: string; table: string }>(`select p.proname as name, t as table from pg_proc p, unnest($1::text[]) t
      where p.pronamespace = 'public'::regnamespace
        and (p.prosecdef or (p.prorettype <> 'trigger'::regtype and not has_function_privilege('harvest_app', p.oid, 'EXECUTE') and not has_function_privilege('harvest_worker', p.oid, 'EXECUTE')))
        and regexp_replace(p.prosrc, '\\ydelete\\s+from\\s+public\\.\\w+', '', 'gi') ~* ('\\y(from|join)\\s+public\\.' || t || '\\y') order by 1, 2`, [tables])).rows;
    expect(direct).toEqual([]);
  });
});
