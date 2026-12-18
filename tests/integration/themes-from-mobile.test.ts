import { expect, it } from "vitest";
import { testDatabase } from "../database";
import { createWorkspace, getWorkspace, updateWorkspaceTheme } from "../../src/server/workspaces";
import { BRAND_THEMES } from "../../src/lib/theme-registry";

// Migration 0174_themes_from_mobile (renumbered at merge if needed): the dropped Harvest and Studio themes move to Original,
// Original becomes the default and the database accepts exactly Original plus the 12 Harvest Mobile themes.
it("moves dropped ministry themes to Original, defaults new ministries to Original and accepts only the 13 themes", async () => {
  const [gold, studio] = ["31111111-1111-4111-8111-111111111111", "32222222-2222-4222-8222-222222222222"];
  const fixture = await testDatabase({ beforeThemesMigration: async (admin) => {
    await admin.query("insert into users (id,name,email) values ('themes-owner','Owner','themes-owner@example.test')");
    for (const [tenant, theme] of [[gold, "harvest"], [studio, "studio"]]) {
      await admin.query("insert into workspaces (tenant_id,name,created_by,brand_theme) values ($1,$2,'themes-owner',$3)", [tenant, `Ministry ${theme}`, theme]);
      await admin.query("insert into workspace_members (tenant_id,user_id,role_id) values ($1,'themes-owner','owner')", [tenant]);
    }
  } });
  try {
    const rows = (await fixture.admin.query("select tenant_id, brand_theme from workspaces where tenant_id = any($1) order by tenant_id", [[gold, studio]])).rows;
    expect(rows).toEqual([{ tenant_id: gold, brand_theme: "original" }, { tenant_id: studio, brand_theme: "original" }]);
    expect((await fixture.admin.query("select column_default from information_schema.columns where table_name='workspaces' and column_name='brand_theme'")).rows[0].column_default).toBe("'original'::text");
    // `themes-owner` already owns the two migrated ministries (one owned ministry per account, 17 Dec 2026): the new one is another person's.
    await fixture.admin.query("insert into users (id,name,email) values ('themes-new','New','themes-new@example.test')");
    const created = await createWorkspace(fixture.db, "themes-new", "New ministry", "church");
    expect((await getWorkspace(fixture.db, "themes-new", created.tenantId)).brandTheme).toBe("original");
    for (const theme of BRAND_THEMES) {
      await updateWorkspaceTheme(fixture.db, "themes-owner", gold, { brandTheme: theme });
      expect((await getWorkspace(fixture.db, "themes-owner", gold)).brandTheme).toBe(theme);
    }
    for (const retired of ["harvest", "studio", "petrol-ember", "claude", "supabase", "discord-linen"])
      await expect(fixture.admin.query("update workspaces set brand_theme=$1 where tenant_id=$2", [retired, gold])).rejects.toMatchObject({ code: "23514" });
    await expect(Promise.resolve().then(() => updateWorkspaceTheme(fixture.db, "themes-owner", gold, { brandTheme: "studio" }))).rejects.toThrow();
  } finally { await fixture.close(); }
});
