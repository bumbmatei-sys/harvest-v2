import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { testDatabase } from "../database";
import { readStoreYourAccess } from "../../src/server/store-your-access";
import { withUser } from "../../src/server/tenancy";

it("pages only the signed-in buyer's active grants, community joins and ready downloads", async () => {
  const fixture = await testDatabase({ migrationOwner: true });
  const tenant = randomUUID(), course = randomUUID(), product = randomUUID(), circle = randomUUID(), file = randomUUID();
  try {
    await fixture.admin.query(`insert into users (id,name,email) values
      ('owner','Owner','owner@example.invalid'), ('buyer','Buyer','buyer@example.invalid'), ('other','Other','other@example.invalid')`);
    await fixture.admin.query("insert into workspaces (tenant_id,name,created_by) values ($1,'Synthetic store','owner')", [tenant]);
    await fixture.admin.query("insert into workspace_members (tenant_id,user_id,role_id) values ($1,'owner','owner')", [tenant]);
    await fixture.admin.query(`insert into catalog_items (tenant_id,id,slug,title,kind,state,visibility) values
      ($1,$2,'test-course','Course','course','published','listed'),
      ($1,$3,'test-product','Product','download','published','community')`, [tenant, course, product]);
    await fixture.admin.query(`insert into catalog_enrolments (tenant_id,item_id,user_id) values
      ($1,$2,'other'), ($1,$3,'buyer')`, [tenant, course, product]);
    await fixture.admin.query(`insert into entitlements (tenant_id,user_id,resource_type,resource_id,catalog_item_id,source) values
      ($1,'other','course',$2,$2,'free_enrolment'), ($1,'buyer','product',$3,$3,'free_enrolment')`, [tenant, course, product]);
    await fixture.admin.query(`insert into communities (tenant_id,id,slug,name,status,first_published_at) values
      ($1,$2,'synthetic-circle','Circle','published',now())`, [tenant, circle]);
    await fixture.admin.query(`insert into community_memberships (tenant_id,community_id,user_id,status,joined_at)
      values ($1,$2,'buyer','active',now())`, [tenant, circle]);
    await fixture.admin.query(`insert into entitlements (tenant_id,user_id,resource_type,resource_id,source)
      values ($1,'buyer','community',$2,'admin_grant')`, [tenant, circle]);
    await fixture.admin.query(`insert into community_product_links (tenant_id,community_id,item_id,position,kind)
      values ($1,$2,$3,0,'download')`, [tenant, circle, product]);
    await fixture.admin.query(`insert into files (tenant_id,id,owner_id,key,name,mime,size,checksum,status)
      values ($1,$2,'owner',$3,'Notes.pdf','application/pdf',10,repeat('a',64),'ready')`, [tenant, file, `workspaces/${tenant}/files/${file}`]);
    await fixture.admin.query(`insert into catalog_files (tenant_id,item_id,file_id,position)
      values ($1,$2,$3,0)`, [tenant, product, file]);

    const query = new URLSearchParams();
    const buyer = await readStoreYourAccess(fixture.db, "buyer", tenant, query);
    expect(buyer.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: circle, kind: "community" }), expect.objectContaining({ id: product, kind: "product" }),
    ]));
    expect(buyer.items).toHaveLength(2);
    expect(buyer.downloads).toEqual([{ productId: product, productSlug: "test-product", productTitle: "Product", fileId: file, name: "Notes.pdf" }]);
    expect(await readStoreYourAccess(fixture.db, "other", tenant, query)).toMatchObject({
      items: [expect.objectContaining({ id: course, kind: "course" })], downloads: [],
    });
    expect(await readStoreYourAccess(fixture.db, "buyer", tenant, new URLSearchParams({ page: "2", downloadsPage: "2" })))
      .toMatchObject({ items: [], downloads: [] });
    expect(await readStoreYourAccess(fixture.db, "buyer", randomUUID(), query)).toMatchObject({ items: [], downloads: [] });
    await expect(readStoreYourAccess(fixture.db, "", tenant, query)).rejects.toMatchObject({ status: 401 });
    await fixture.admin.query("update entitlements set revoked_at=now() where catalog_item_id=$1", [product]);
    expect(await readStoreYourAccess(fixture.db, "buyer", tenant, query)).toMatchObject({
      items: [expect.objectContaining({ id: circle })], downloads: [],
    });
    // The restricted definer owner can read the seeded course grant only while the inherited flag is cleared.
    await fixture.admin.query(`create policy test_store_access_scope on public.entitlements
      as restrictive for select to ${fixture.migrationOwner}
      using (current_setting('app.catalog_my_learning', true) = '')`);
    await withUser(fixture.db, "other", async (tx) => {
      const prior = randomUUID();
      await tx.execute(sql`select set_config('app.catalog_tenant', ${prior}, true),
        set_config('app.community_definer_tenant', ${prior}, true),
        set_config('app.catalog_my_learning', 'on', true)`);
      const access = await tx.execute(sql`select public.store_your_access(${tenant}::uuid, 1, 1) as access`);
      expect(access.rows[0]).toMatchObject({
        access: { items: [expect.objectContaining({ id: course, kind: "course" })], downloads: [] },
      });
      const result = await tx.execute(sql`select current_setting('app.catalog_tenant', true) as catalog,
        current_setting('app.community_definer_tenant', true) as community,
        current_setting('app.catalog_my_learning', true) as my_learning`);
      expect(result.rows[0]).toEqual({ catalog: prior, community: prior, my_learning: "on" });
    });
  } finally { await fixture.close(); }
});
