# Ministry page is link in bio: plan

Status: plan only, 13 Dec 2026. Nothing here is built, activated or deployed. Founder decisions behind it: [13 Dec record](../decisions/2026-12-05-founder-decisions.md#ministry-page-is-link-in-bio-founder-13-dec-2026). Inputs: the founder's staging test of 12 Dec (Ministry page section of the roadmap), `docs/plans/link-in-bio.md`, `docs/acceptance/link-in-bio.md`, `docs/acceptance/ministry-profile.md`, `docs/acceptance/creator-pages.md`, `docs/acceptance/church-directory-server.md`, `docs/acceptance/give-page.md`. Checked against `main` at `1d274a4` (migrations end at 0243).

## Short answer

Link in bio becomes the ministry page: one editor, one public page at `/l/<handle>`. The separate Ministry page editor (Operations > Ministry > Ministry page, `/church-profile`) is retired.

- **Facts move in, structure stays.** Denomination, service times, locations, website, email and phone move into a new **Ministry details** step of the link-in-bio editor. They stay structured fields in the existing ministry profile tables (migration 0145), because the directory and referrals search and filter them.
- **Facts show only through blocks the owner adds** (About, Service times, Locations, Contact), like courses and products.
- **One handle**, from link in bio, for every public page (link in bio, creator page, directory card).
- **The directory lists every ministry type** with a type filter, on a public page visitors can browse.
- **Staging shows every screen.** Anything that reaches real people outside Harvest or moves money stays off.
- Websites come later as their own product.

## Founder decisions (13 Dec 2026)

| Topic | Decision | Effect on this plan |
| --- | --- | --- |
| Staging | "Turn everything on. How am I going to test all features if I don't see them?" | Every screen gate opens on staging; outside contact, email and payments stay off |
| Ministry page vs link in bio | "Ministry page is the link in bio. Later we will create websites as well." | One editor and one public page; the Ministry page editor is retired |
| Email and phone | One "Show on public page" switch each, off by default | In Ministry details; only the owner can switch them on (as today) |
| Tradition | Rename to Denomination, a short list plus Other | Optional field; used by the directory filter |
| Handle | One handle, taken from link in bio | Creator page and directory use it |
| Courses and products | Only as blocks the owner adds | No automatic Offerings tab |
| Public address | Keep `/l/<handle>` for now | A shorter address can come at launch |
| Directory | Every ministry, evangelist and missionary, not churches only | Type filter from the ministry type (`church`, `ministry_nonprofit`, `evangelist_missionary`) |
| Menu name | "Link in bio", not "Ministry page" | The menu keeps Public > Website > Link in bio |
| Menu place | "Link in bio in public. With website builder when it will be and blog." | Stays in the Public section's Website group beside Articles (blog) and the website builder when it is built; this is already the `website` group in `src/lib/navigation.ts`, so no move is needed |
| About, service times, locations | Only as blocks the owner adds | Nothing appears under the header unless added |
| Denomination list | As proposed | Non-denominational, Baptist, Pentecostal, Charismatic, Evangelical, Methodist, Presbyterian, Lutheran, Anglican, Reformed, Adventist, Orthodox, Catholic, Other |
| Directory page | A public page where visitors browse it | Not only the search inside Harvest used for linking churches |
| Verifying evangelists and missionaries | Same proof as churches | A document, or a website matching the email domain |

## Why link in bio looked missing on staging

`linkInBioEnabled()` (`src/server/link-in-bio-mode.ts`) is on only when `NODE_ENV`, `VERCEL_ENV` and `HARVEST_ENV` are all not `production`. The staging Worker is a production Next.js build (`NODE_ENV=production`; `HARVEST_ENV=staging` does not open the gate, see `docs/setup/feature-flags.md`). With the gate closed the menu entry is dropped (`src/server/nav-features.ts`), the editor answers not found and `/l/<handle>` answers 404, on phones and desktop alike. Discover, courses and products, creator pages, Events, Newsletter, Docs, Articles, Ways to give, Fundraising, `/give` and the directory have the same kind of gate.

The Ministry page editor has no gate, so it was the only public-facing editor on staging. Its public view is the creator page (`/creators/<tenantId>`, behind the Discover gate), so publishing it led to no page a visitor could open.

## How the one page works

The link-in-bio editor gains one step, **Ministry details**. Its facts feed the header and the blocks.

| Fact | Where the owner types it | Where it shows publicly |
| --- | --- | --- |
| Name, profile picture, cover, short bio, social links | Profile step (as today) | Page header, always |
| Longer description | Ministry details | About block, when added |
| Denomination | Ministry details (the list above, plus Other) | About block; directory filter |
| Service times | Ministry details, per location | Service times block, when added |
| Locations | Ministry details | Locations block with Open in maps; directory search by city |
| Website | Ministry details | Header icon row |
| Email, phone | Ministry details, each with "Show on public page" (off) | Contact block, only when switched on |
| Ministry type | Already chosen at sign-up | Directory type filter |

The existing Contact and Location blocks read from Ministry details instead of asking for the same values again. Courses, products, giving, forms and the other blocks stay as they are.

## What happens to the Ministry page editor

1. **Menu:** the `churchProfile` entry (Operations > Ministry > Ministry page) is removed. `/workspaces/:id/church-profile` redirects to the link-in-bio editor on the Ministry details step.
2. **Data:** the facts stay in the ministry profile tables (0145). Ministry details reads and writes them, so the directory, referrals and the creator page keep working without moving data.
3. **Duplicates:** where both hold a name, picture, cover, description or social links, link in bio's value wins. A one-time step copies the ministry profile's value only where link in bio's is empty.
4. **Visibility:** the Public, Members and Staff choice per field disappears. Everything in Ministry details is public once the page is published, except email and phone, which follow their switch. Values stored as Staff stay hidden until the owner opens Ministry details and saves, so nothing turns public by surprise.
5. **Who can edit:** link in bio's rule (`bio:manage`: owners, admins and Website collaborators) replaces the profile API's `members:write`, except that only the owner can switch email or phone public.

## Publishing, the public link, the directory and the creator page

| Step | What happens |
| --- | --- |
| Find it | Public > Website > Link in bio, on phone and desktop |
| Publish | The Publish step already checks the handle and requires a profile picture. Publishing also marks the ministry profile published; there is no second switch |
| See the link | The editor already shows the link with Copy once published; add Share and QR beside it, reusing the share dialog visitors see (`BioShare`) |
| Directory | A "List in the directory" switch on the Publish step, with its state (Waiting for review or Verified). Harvest staff verify with proof, a document or a website matching the email domain (4 Dec decision), for every ministry type (13 Dec) |
| Directory card | Name, picture, type, denomination and city, linking to `/l/<handle>` |
| Directory page | A public page where visitors browse and filter by type, denomination and city (route chosen in its PR; the Connect PRD's `/churches/[slug]` profile is replaced by `/l/<handle>`) |
| Creator page | Moves to the same handle (the old `/creators/<tenantId>` redirects); its header reads the same Profile facts. It stays the Discover view of what the ministry offers (5 Dec decision) |
| `/give` | Unchanged: one page per fundraiser, linked from a block the owner adds |

## Staging: everything on

- **How:** the screen gates (about 25: link in bio, Discover, catalog, creator pages, Events, Communities, Newsletter screens, Docs, Articles, Ways to give, Fundraising, `/give`, the directory and others) learn one extra rule: on when the server is staging. Production is unchanged.
- **Stays off on staging,** because these reach real people outside Harvest or move money:
  - "Message me" and other public intake (synthetic-only, as today)
  - Email to anyone but the allowlisted test address (the existing staging email allowlist stays)
  - Payments and checkout
  - Posting to real social accounts and outgoing webhooks
- **Search engines:** a published `/l/<handle>` page has no noindex tag today, so the same PR adds noindex for the whole staging site.
- **Data:** staging has its own database; nothing created there reaches production.

## The six Ministry page fixes from the 12 Dec staging test

| Fix | Under this plan |
| --- | --- |
| 1. Remove Public/Staff visibility on each field | Goes with the old editor; Ministry details has no visibility menu; email and phone have one switch each, off by default |
| 2. Cover and profile picture from the phone gallery | Link in bio already uploads from the device through the scanned upload (`EventCoverPicker`); the old Storage picker (`FilePicker`) goes with the old editor |
| 3. Remove or explain the Tradition field | Renamed Denomination, optional, short list plus Other |
| 4. Save button hidden behind the bottom bar | Fixed once in the shared `StickySaveBar` (today `sticky bottom-2`): it sits above the phone bottom tabs in every editor |
| 5. Show the public link after publishing | Link in bio already shows it with Copy; add Share and QR |
| 6. Clarify ministry page vs link in bio | Settled: there is only link in bio |

New or changed visual pieces (Ministry details step, About, Service times and Locations blocks, the directory switch) go on a kit item approval list for the founder before anything is built (kit item approval gate, CLAUDE.md).

## Build order

Five PRs, smallest first. PRs 1 and 2 need no migration; every decision the five need is made. The next free migration follows the last entry on main (0243 now); renumber at merge as usual.

| PR | What it does | Migration |
| --- | --- | --- |
| 1. Staging on | Screen gates open on staging; sending, intake and payments stay off; whole staging site noindex | No |
| 2. Save bar | Shared save bar sits above the phone bottom tabs | No |
| 3. Ministry details server | `bio:manage` may save the facts; owner-only email and phone rule kept; Tradition becomes Denomination with its list; visibility collapses to public plus the two switches; publishing link in bio publishes the facts; one-time copy of empty header facts | Yes |
| 4. Ministry details screens | The new step; About, Service times and Locations blocks; Contact and Location blocks read the facts; Share and QR beside the link; directory switch; old menu entry removed and its address redirected. Kit list to the founder first | No |
| 5. One handle and directory page | Creator page and directory cards at the link-in-bio handle (old addresses redirect); directory search gets the type filter; the public directory page (kit list first) | Maybe |

Each PR gets a separate independent review. No merge, deployment, production migration or activation without the founder.

## Questions

None open. The founder answered the last five on 13 Dec (menu name, facts as blocks, denomination list, public directory page, verification proof); they are in the decisions table above.
