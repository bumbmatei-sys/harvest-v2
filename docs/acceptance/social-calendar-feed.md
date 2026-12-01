# Social posts calendar subscription link (server) acceptance

Roadmap row: "Later: connecting the features together" > "Social posts in your own Google or Microsoft calendar: opt-in per person and per calendar, title and time only. First a private subscription link (read-only, revocable, no calendar permission), later a full push once calendar writes are reviewed." This PR is the first part only, server side. Migration `0170_social_calendar_feed` (number taken at merge). No screen: the Planner or Settings > Social accounts needs a small "Add to my calendar" control later (kit item list first).

## What it does

- `POST /api/workspaces/:tenantId/social/calendar-feed` creates your link, or replaces it (the old address stops working at once). The answer carries the address once: `<app origin>/api/feeds/social/<secret>.ics`. The origin comes from the existing site-address setting (`appLink`), never a hard-coded domain.
- `GET` on the same route says whether you have a link and since when. It never returns the address again. `DELETE` removes it.
- `GET /api/feeds/social/<secret>.ics` is the subscription a calendar app polls. It needs no session and gives the calendar no permission over anything.
- Contents: the ministry's posts that are scheduled (or being published), from a day ago up to the planner's 366-day horizon, at most 500. Each event is 15 minutes at the scheduled time, `CLASS:PRIVATE`, shown as free. The title is the platform name plus the post's own title, or its first line, cut at 80 characters. The rest of the post, media, accounts, people and links are never in the feed. Published, cancelled and failed posts drop out on the next refresh. UIDs are stable, so calendars update events in place.

## Access and privacy

- Opt-in per person per ministry: nothing exists until the person creates it. Only people with Social access (owners and admins, or a collaborator with Social at manage; the same `social:schedule` rule as the Planner) can create one.
- The secret is 32 random bytes. Only its SHA-256 is stored (`social_calendar_feeds.token_hash`); the app role cannot read the hash column, and each person sees only their own row, even an owner (row policy plus column grants).
- The address resolves only through `public.social_calendar_feed_owner(hash)` (security definer, app role only, returns the person and ministry, nothing else). The posts are then read as that person through `withTenant`, so every refresh re-checks membership, role, collaborator grants and per-feature access. Losing Social access stops the feed at once; leaving the ministry deletes the row (foreign key cascade).
- Unknown, malformed, replaced or removed addresses, a person without access, and Social switched off all answer the same plain 404. Responses are `private, no-store`, `noindex`, `no-referrer`. Nothing about the caller is read or stored; refreshes are not logged.
- Create and remove are audited (`social.calendar_feed.create` / `.revoke`, no secret, no metadata).
- Off wherever Social is off: the routes use the Social Publish gate (`socialRouteDeps`), so production answers 404 today.
- Data-download review: `social_calendar_feeds.user_id` is classified as an access credential that is not exported (`tests/integration/your-data-coverage.test.ts`).

## Evidence

- `tests/integration/social-calendar-feed.test.ts`: opt-in and once-only address, hash only, audit without metadata; title-and-time-only contents and drop-out after cancel, lines folded at 75 octets; identical 404 for unknown, malformed, replaced, removed and Social off; members, viewers and outsiders refused; role change to member stops the feed and back to admin restores it; membership removal deletes the row; owners cannot see other people's rows, read the hash or insert for someone else; the resolver is not executable by `PUBLIC`.
- `tests/unit/social-calendar-feed.test.ts`: titles, truncation, iCalendar escaping and folding, stable UIDs, no post body.

## Later

- A screen control to create, copy, replace and remove the link (kit list for approval first).
- The full push into a connected Google or Microsoft calendar, after calendar writes are reviewed (see the Office calendar acceptance).
