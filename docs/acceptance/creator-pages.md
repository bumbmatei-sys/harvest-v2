# Creator page, author page and "More from this creator" (server)

Roadmap rows "Creator pages" and "author page" (Courses and products, free for now). Server only: the screens come in a later UI PR with a kit item list for the founder's approval first. Working migration **`0172_creator_pages`** (renumber at merge after whatever merges first; never renumber a merged one). No table, column or table grant is added.

Sources: communities PRD §7.1 ("More from This Creator"), §8 (cards with only approved public metadata, creator or ministry display name), the free courses and products design §6 (sanitized catalogue, no learner names, counts or grant state), and the founder's 16 Nov rule that everything is free until the LLC. The block-built creator page of the older PRD (headline, links, product blocks) is Link in bio, which is already built; this adds the automatic page that lists everything a ministry or creator offers publicly.

## Routes

All three sit behind the existing catalogue gate (`freeCatalogEnabled`: off in production; the same condition as the Discover gate `discoverGateOpen`, so these pages never open where Discover is closed) and share a new public read limit, `creator-page`, 60 requests per visitor per minute.

| Route | Contract |
| --- | --- |
| `GET /api/public/ministries/{tenantId}/page?type=&cursor=&limit=` | `{ name, profile, counts: { community, course, product }, items, next }`. `profile` is the published ministry profile (the existing public projection) or null. `items` is one page (default 24, at most 48) of the ministry's public listings, newest change first, optionally one `type`. `name` is the profile's public name, else the listing host name. 404 when the ministry has neither a published profile nor a public listing, and for a malformed or unknown id. Unknown query keys, a bad type or a bad cursor answer 400. |
| `GET /api/public/ministries/{tenantId}/authors/{authorId}?after=&limit=` | `{ author: { id, name }, items, next }`: the author's public courses and products, the catalogue directory's own rule and card shape (cover link, price label). 404 when the author has nothing public in that ministry, so the route cannot tell whether an account exists or belongs to the ministry. |
| `GET /api/catalog/{slug}/more?limit=` | `{ items }`: up to 12 (default 6) of the same ministry's public listings, without the item itself. Answers only for an item anyone may open by its link (published; listed, unlisted or public). A members-only, hidden, draft, archived or unknown item answers 404, so it never reveals which ministry owns a private item. |

Cards are the Discover card (`type, id, slug, name, summary, hostName, category, language, audience, free, pricing, admission, updatedAt`). No tenant id, member, enrolment, review or grant data.

## Visibility rule

One helper, `public.creator_visible_listings(tenant)`, holds the rule, copied word for word from `discover_search` and `discover_recommend`: the listing is approved for exactly its current public fields, the ministry is not suspended, and a course or product also needs the owner's opt-in and a still published, listed or public catalogue item (`catalog_discover_current`). So the creator page shows what Discover shows for that ministry, nothing more; a test asserts that parity. **Note for PR #324 (Harvest takedown):** it adds `community_harvest_hidden` to `discover_search` and `discover_recommend`; whichever of the two merges second must add the same community filter to `creator_visible_listings` (one place). Add a taken-down community to the parity test in the same change.

## Database

- `creator_visible_listings(uuid)`: plain SQL, `search_path` pinned, EXECUTE revoked from PUBLIC (the app role cannot call it; only the two definers do).
- `creator_listings(uuid,text,timestamptz,uuid,integer)` and `catalog_more_from_creator(text,integer)`: SECURITY DEFINER, `search_path` pinned, schema-qualified names, EXECUTE for `harvest_app` only (not PUBLIC, not the worker role). Both call `community_definer_reset`, `blog_scope_clear` and `account_self_reset` on entry and exit and use only existing flags (`app.discover_read`, `app.catalog_slug`, and `app.catalog_tenant` inside `catalog_discover_current`), all already in those reset lists. Keyset paging on `(updated_at, resource_id)`.

## Evidence (author-executed, synthetic data, local Postgres 16)

| Check | Result |
| --- | --- |
| lint (ESLint and source guards), typecheck | Passed |
| Unit, full | 189 files, 2106 tests passed |
| `tests/integration/creator-page.test.ts` (restricted migration owner) | 8 passed: approved community, courses and download listed with counts; card field allowlist and no tenant id; parity with Discover search; unapproved, link-only, members-only, draft and other-ministry items left out; type filter and cursor paging across every item; bad type, cursor and extra keys 400; empty, unknown and malformed ministry 404; profile-only ministry; author page by author, paging, 404 for other, unknown, foreign or empty authors; more-from-creator excludes the item, works under a link-only item, 404 under members-only, draft and unknown items; flags blank after both definers; definer and grant shape (worker and PUBLIC refused, helper not callable by the app); suspended ministry hides every listing (a published profile still shows on its own, as it already does publicly); an approved course that later goes stale, is opted out, turns members-only, link-only or archived drops out of the page, the author page and More while its Discover row stays in place, with Discover parity kept; gate off in production |
| Regressions | community-c23-hardening, worker-role, worker-role-owner, discover-server, catalog-resources, catalog-landing, free-catalog, public-read-limit, hc02 and hc03 definer-owner, blog, your-data-coverage: 12 files, 87 tests passed |

CI runs the full suites (migrations and RLS, browser shards, build). The Neon migration check runs from `main` only. Production migrations from 0031 on remain unapplied; nothing is deployed. All five HC-02 gates remain **UNAPPROVED** for activation.

## Not in this PR

1. Screens (creator page, author page, More from this creator strip): a later UI PR, kit item list for the founder first.
2. A readable address for the creator page (a handle instead of the ministry id): needs a decision on which handle (link in bio, blog or a new one).
3. "Include with membership" (PRD §7.1 conditional access): not built. The founder decided on 26 Nov that a shelf link grants nothing and members enrol in one click; members-only items already exist as the `community` visibility (0144). Included access belongs with paid tiers (C17 and C18), after the LLC.
4. Paid items: checkout stays off until the LLC.
