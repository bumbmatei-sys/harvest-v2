# RSVP to public events by a signed-in visitor (for the senior reviewer)

Founder decision: signed-in visitors, members or not, may RSVP to events the ministry lists on its public page. "Show on public page" defaults to off; publishing an event does not list it.

## The narrow path (migration 0251, `public.event_public_rsvp(handle, slug, state)`, definer)

- Signed in only (`app.user_id`); state is `going` or `not_going`.
- Opens only for an event of a **published** ministry page that is **listed**, **published** and **not ended**. Everything else answers `not_found` (the same 404 as an unknown event).
- Writes only the caller's own `event_rsvps` row (upsert on tenant, event, user). A row created here carries the fixed source `{"public": ...}`; a member's existing row keeps its member source.
- Capacity is checked after locking the event row (`FOR UPDATE`) using `events_occupied`, so concurrent visitors cannot exceed it. A repeated `going` by someone already going is not refused. No waitlist for visitors: a full event answers `full`.
- `events_occupied` (the one existing function changed) also counts `public` rows while the event stays listed, so the member path and the visitor path share one capacity.
- Nothing else is created: no membership, CRM contact, consent or message. Existing generic routes (`GET .../events/[eventId]`, roster, `.../rsvp`) stay closed to a visitor (404); the visitor sees their answer only in the page that just answered.
- Account export and erasure already cover `event_rsvps.user_id` (the export's `events` list reads the caller's own rows; the column is `ON DELETE CASCADE` from `users`), so a visitor's row, source `public` included, is exported and erased with the account. `event_public_pages` holds only the ministry's listing settings (slug, listed, online, show_location) and no person data; it has its privacy-review entry in `your-data-coverage`.
- A visitor's name appears on the managers' roster (managers only, as for members).
- Hosts see the going count; the roster (managers only) lists visitor ids with `eligible: false`.

## Other review items in the same change

- **Location privacy:** `event_public_pages.show_location` defaults to false. The public list and event page show the place only when the manager turned it on and the event is not online. The editor has "Show location publicly" next to "Show on public page" and "Online event".
- **Give list policy:** `ministry_give_list` now keys on a dedicated transaction-local flag `app.ministry_give_list` (holds the ministry id), set only inside `ministry_public_give_pages`, cleared before it returns, and added exactly once to `blog_scope_clear`, `account_self_reset` and `community_definer_reset` (the migration fails if a body does not hold the anchor exactly once). Published is filtered inside the query before `LIMIT 20` (a second policy on `fundraising_campaigns` under the same flag).
- Journal trailing newline restored.

## Evidence

`tests/integration/public-events.test.ts`: outsider going, repeat going, cancel; full at capacity 2; unlisted, draft and unknown slug give 404; generic routes closed to the visitor; the host's roster lists the visitor; no membership or contact row; unlisting closes the path; location hidden by default, shown on request, never for online events. `public-give.test.ts` for the give list. Also green: unit (3055), role-matrix events, events-e01, event-checkins, your-data export and delete, give-page, link-in-bio, ways-to-give; `tests/e2e/public-ministry.spec.ts` (axe 2.2 AA, 44px, focus on the new step heading).

## For the reviewer

A visitor who RSVPs "going" does not get the join link (the join action stays member-only). A visitor row is not shown to the visitor after a reload (no read path), by design.
