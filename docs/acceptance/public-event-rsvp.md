# RSVP to public events by any signed-in visitor (for the senior reviewer)

Founder decision: signed-in visitors, members or not, may RSVP to events the ministry lists on its public page. The explicit "Show on public page" switch stays and defaults to off; publishing an event does not list it.

## What changed (one function, in migration 0251)

`public.events_sources(tenant, event, user, now, unmuted)` gets a third branch: a constant `public:<slug>` source (epoch all zero, no expiry) while the event is **listed and published** and a user id is present. Admission of every RSVP is a source, so no other rule is touched:

- Capacity, waitlist and the "full" answer: unchanged (`events_occupied`, `events_waiting_ahead`).
- Own row only: `events_project` shows a visitor only their own answer. The roster stays manager-only.
- Unlisting or cancelling removes the source: the visitor's RSVP is refused and their row stops counting.
- Draft and unlisted events give no source: RSVP, get and list answer the same 404 as an unknown event.
- Ended events are refused by the existing `rsvp` action.
- Account export (`events`) and account erasure already cover `event_rsvps.user_id`; a visitor's row is the same table, so no new personal-data table exists.
- No CRM contact, marketing consent or email is created by a visitor RSVP (the existing RSVP records an outbox event, as for members; nothing sends from it here). Hosts see the going count; visitor ids appear in the roster only for managers who can already read it.

## Behaviour to review

- A non-member who RSVPs "going" can later use the existing join-link rule for that event (going attendees get the link inside the join window). A host who does not want a meeting link shown to visitors should not list that event.
- `events_sources` is also called from the dashboard, check-in and reminder paths; outside the events definers `event_public_pages` returns no rows under row security, so those paths see no visitor source.
- The generic `/api/workspaces/[tenantId]/events/[eventId]/rsvp`, `GET .../events/[eventId]` and the public `/l/[handle]/events/[slug]/rsvp` route now answer visitors for listed events only.

## Evidence

`tests/integration/public-events.test.ts` ("lets any signed-in visitor RSVP…"): unlisted gives 404 to members and non-members; listed gives going for a non-member and a member; the third going is `full` at capacity 2; the visitor sees only their own RSVP and gets 404 on the roster; cancelling lowers the count; the host's roster lists the visitor; no contact row exists; unlisting and drafts refuse. Also green: `launch-gate-roles-events`, `events-e01`, `event-checkins`, `your-data-export`, `your-data-delete`, and `tests/e2e/public-ministry.spec.ts` (RSVP going then not going).
