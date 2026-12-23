# Office browser

Working migration `0232_office_browser` (renumbered at merge if needed). Roadmap item "Office browser". Screen: Office › Browser at `/workspaces/{tenantId}/browser`, after Calendar in the typed navigation registry (group `office`, feature `office`, label "Browser"). Kit items approved by the founder on 11 Dec 2026 ("approve all"): see `docs/ui-sources.md`, Office browser.

## Access

- New capability `office:browser` in the `office` access area: owners and admins, and a collaborator with Office access at manage. Members, viewers and guests have none; the navigation row is hidden for them.
- Like the other Office screens, the page and the routes follow the Office gate (`officeGateOpen`: never in production, only while Communities are on). Closed gate: the page is a 404 before any session work and the routes answer an empty 404.
- A member without access, a person from another ministry, an unknown or someone else's bookmark, and a malformed id all get the same neutral 404 (`Ministry unavailable.`).

## Routes

| Route | Contract |
| --- | --- |
| `GET /api/workspaces/{tenantId}/office/bookmarks` | `{ bookmarks: [{ id, title, url, position, createdAt }], noticeDismissed }` for the signed-in person in this ministry, in position order. |
| `POST /api/workspaces/{tenantId}/office/bookmarks` | `{ url, title? }`. The address must be http(s); a bare domain gets `https://`; other schemes, user names or passwords, a bare word and addresses over 2048 characters are 400. Title 1 to 120 characters after trimming (default: the host). At most 200 per person and ministry: the 201st is 409 `bookmark_limit`. Returns `{ bookmark }`. |
| `PATCH /api/workspaces/{tenantId}/office/bookmarks/{bookmarkId}` | `{ title }` renames the person's own bookmark. |
| `DELETE /api/workspaces/{tenantId}/office/bookmarks/{bookmarkId}` | Removes the person's own bookmark. `{ removed: true }`. |
| `POST /api/workspaces/{tenantId}/office/browser-notice` | Remembers that the person dismissed the notice (idempotent). `{ noticeDismissed: true }`. |

Writes need the same-origin check; bodies over 8 KB are refused; responses are `private, no-store` with no referrer.

## Data (0232)

- `office_bookmarks` (`id`, `tenant_id`, `user_id`, `title` ≤ 120, `url` ≤ 2048 and http(s) only, `position`, `created_at`) and `office_browser_settings` (`tenant_id`, `user_id`, `notice_dismissed_at`): the notice dismissal is a small per-person row (chosen over a column on a shared table so the same own-rows policy covers it). Both cascade with the membership.
- Row security enabled and forced; `harvest_app` sees and writes only rows whose `tenant_id` and `user_id` match the transaction's settings. Updates are column-limited (`title`, `position`; `notice_dismissed_at`).
- The 200 limit is also a `BEFORE INSERT` trigger behind a per-person transaction lock (the service takes the same lock first and answers 409 before the trigger's check violation).
- Download my data (`account_export`) lists the person's own rows in every ministry as `officeBookmarks` (ministry, title, address, position, created) and `officeBrowserSettings` (ministry, notice dismissed), through an export-only read policy (the `discover_saves` pattern of 0190). Account deletion needs no patch: both tables cascade with the membership rows it removes.

## Screen

- No visible page title (founder, 11 Dec 2026): the h1 "Browser" is for screen readers only, the tab strip sits at the top under the app header and the notice follows it until dismissed.
- Tabs live only in page state (never stored), up to 10, at least one always open (closing the last leaves a new empty tab). Ctrl/Cmd+T opens and Ctrl/Cmd+W closes a tab while focus is on the page; Delete closes the focused tab; the More menu has New tab and Close tab.
- The tab icon is an `<img>` of the site's own `/favicon.ico`, loaded by the browser with no referrer, with a globe fallback. Harvest never fetches, proxies or stores a site.
- Address bar: `https://` prefix (hidden while the text carries its own scheme, so an http address shows whole and no scheme shows twice), Enter loads, invalid input shows "Enter a web address". No search engine. The star adds or removes a bookmark for the loaded address.
- Back and forward walk the tab's own history of addresses entered in Harvest; reload re-mounts the frame.
- Harvest's own origin (the configured app origin, passed from the server) is never framed: with scripts and same-origin allowed, a page of that origin could lift its sandbox and script the page around it. Such an address shows the card with Open in a new tab at once (`framable` in `src/lib/office/browser.ts`).
- The frame: `sandbox="allow-scripts allow-forms allow-popups allow-same-origin"`, `referrerpolicy="no-referrer"`, only for the address the person entered. A browser cannot tell reliably whether a site refuses framing, so when the frame errors or no load event arrives within 8 seconds the empty-state17 card "This site can't be shown here" offers Open in a new tab (`noopener noreferrer`). The More menu always offers it.
- The notice ("Some sites refuse to open inside Harvest and open in a new tab instead.") has a dismiss button; the dismissal is saved per person on the server, not in browser storage.
- Bookmarks menu: list (title over host), open in the current tab, rename in place, remove.
- Phones (below 1024px): one tab at a time; the tab-count button opens a full-screen tab switcher (the shared PhoneDrawer) with each tab, its close button and New tab; the address bar and buttons are 44px; no sideways scroll.

## Tests

- Unit `tests/unit/office-browser.test.ts`: address validation and normalization, the same-origin rule, host, favicon and field text, input schema, the capability matrix.
- Integration `tests/integration/office-browser.test.ts`: add, list, rename, remove; URL and title validation in the service and in database checks; own rows only (row security, including a refused insert for someone else); members, viewers, other ministries and malformed ids → neutral 404; the 200 limit in the service (409) and the database (trigger); notice dismissal per person; the person's own bookmarks and notice row in Download my data and nobody else's; rows go with the membership.
- E2E `tests/e2e/office-browser.spec.ts`: tabs (Ctrl+T, +, ×, Ctrl+W), address validation, a local page served by the test server under another origin (`localhost` instead of `127.0.0.1`, `/offline.html`) in the frame, Harvest's own origin shown as the card and never framed, a held-open synthetic host showing the blocked card, back, forward and reload, bookmarks add, rename (kept across a reload), open and remove, the phone tab switcher, the notice dismissal kept after a reload, the neutral 404 for a non-member; axe WCAG 2.2 AA (the site inside the frame excluded), no sideways scroll and 44px phone targets at 1280, 768 and 390 in light and dark.

Nothing is activated: no production migration, deployment or real outbound traffic. HC-02 activation gates remain unapproved.

## Layout (23 Dec 2026)

Look only; behaviour and safety above are unchanged. Tabs and address form one band at the top of the sheet and the site fills the rest; on phones the screen ends above the dock and the tab switcher is the shared drawer at 80% of the screen. Notes: `docs/ui-sources/browser-screen.md`.
