// A big ministry of made-up data for the speed measurements, added on top of the demo ministry: 5,000 people, 20,000 gifts, 300 events, a community
// of 1,000 members with 500 posts, 200 docs and 100 projects. Bulk inserts as the database owner, so it takes seconds; local test databases only.
import type { Pool } from "pg";

export const bigCounts = { people: 5_000, gifts: 20_000, events: 300, members: 1_000, posts: 500, docs: 200, projects: 100 };
/** A ministry of the size expected in the beta: 300 people and 1,000 gifts, the rest in proportion. */
export const betaCounts: typeof bigCounts = { people: 300, gifts: 1_000, events: 50, members: 100, posts: 50, docs: 30, projects: 10 };

export async function seedBigMinistry(admin: Pool, tenant: string, owner: string, n = bigCounts) {
  const run = (text: string, values: unknown[]) => admin.query(text, values);
  await run(`insert into contacts (tenant_id, name)
    select $1, name from (select (array['Ana','Ben','Cara','Dan','Eva','Filip','Grace','Hope','Ion','Joy'])[1 + g % 10] || ' ' ||
      (array['Popescu','Smith','Kim','Okafor','Silva','Novak','Ionescu','Brown','Garcia','Lee'])[1 + (g / 10) % 10] || ' ' || g as name from generate_series(1, $2::int) g) people`, [tenant, n.people]);
  await run(`insert into giving_ledger_entries (tenant_id, amount_cents, currency, kind, gift_date, confirmed_by, idempotency_key, fingerprint)
    select $1, 500 + g % 9000, case when g % 10 = 0 then 'EUR' else 'USD' end, 'gift', current_date - (g % 700), $2, 'big.' || g, repeat('b', 64) from generate_series(1, $3::int) g`, [tenant, owner, n.gifts]);
  // Four gifts in five name a person.
  await run(`with people as (select id, row_number() over (order by id) as at from contacts where tenant_id = $1),
      gifts as (select id, row_number() over (order by id) as at from giving_ledger_entries where tenant_id = $1 and idempotency_key like 'big.%')
    insert into giving_contact_links (tenant_id, entry_id, contact_id, created_by)
    select $1, gifts.id, people.id, $2 from gifts join people on people.at = 1 + gifts.at % (select count(*) from people) where gifts.at % 5 <> 0`, [tenant, owner]);
  await run(`insert into campaigns (tenant_id, owner_user_id, type, name, idempotency_key, fingerprint)
    select $1, $2, 'conference', 'Big project ' || g, 'big.' || g, repeat('c', 64) from generate_series(1, $3::int) g`, [tenant, owner, n.projects]);
  await run(`insert into events (tenant_id, id, title, time_zone, starts_at, ends_at)
    select $1, gen_random_uuid(), 'Big event ' || g, 'UTC', now() + ((g - 100) || ' days')::interval, now() + ((g - 100) || ' days')::interval + interval '2 hours' from generate_series(1, $2::int) g`, [tenant, n.events]);
  await run(`with made as (insert into docs (tenant_id, title, owner_id, visibility) select $1, 'Big document ' || g, $2, 'ministry' from generate_series(1, $3::int) g returning id)
    insert into doc_pages (tenant_id, doc_id, content, created_by)
    select $1, id, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Made-up notes."}]}]}'::jsonb, $2 from made`, [tenant, owner, n.docs]);
  const { rows: [community] } = await admin.query<{ id: string }>("select id from communities where tenant_id = $1 order by created_at, id limit 1", [tenant]);
  if (community) {
    await run(`insert into users (id, name, email, email_verified)
      select 'big-member-' || g || '-' || $1::text, 'Member ' || g, 'big-member-' || g || '-' || $1::text || '@example.invalid', true from generate_series(1, $2::int) g`, [tenant, n.members]);
    await run(`insert into community_memberships (tenant_id, community_id, user_id, role, status, joined_at)
      select $1::uuid, $2::uuid, 'big-member-' || g || '-' || $1::text, 'member', 'active', now() - (g || ' minutes')::interval from generate_series(1, $3::int) g`, [tenant, community.id, n.members]);
    await run(`with category as (select id from community_categories where tenant_id = $1 and community_id = $2 order by position limit 1)
      insert into community_posts (tenant_id, community_id, category_id, author_id, title, body, created_at)
      select $1::uuid, $2::uuid, category.id, 'big-member-' || (1 + g % $4::int) || '-' || $1::text, 'Made-up post ' || g,
        '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"A made-up post for the speed test."}]}]}'::jsonb, now() - (g || ' minutes')::interval
      from category, generate_series(1, $3::int) g`, [tenant, community.id, n.posts, n.members]);
  }
  await admin.query("analyze");
  return n;
}
