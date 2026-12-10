# Community Live L5 control-room backend

This slice stacks on [L3 draft #387](https://github.com/bumbmatei-sys/harvest-v2/pull/387) (its current head) for the event revisions, report scope and guarded comment actions. It uses the merged L1 lifecycle and does not depend on L4. Prayer collection remains unavailable, so the control room contains no prayer counts, content or actions. Both `HARVEST_COMMUNITY_LIVE_COMMENTS=enabled` and `HARVEST_COMMUNITY_LIVE_CONTROL_ROOM=enabled` are required for local synthetic verification. Production refuses the routes and services.

| Route | Contract |
| --- | --- |
| `GET /api/communities/:slug/live/control-room` | In a published community, an authorized owner, admin or moderator gets the most recently started live event, up to 12 scheduled events, the selected event and bounded queue views. Scheduled events from the preceding day remain visible if the event has not started. |
| `GET .../control-room/:eventId` | Selects an exact scoped event. Owner/admin may inspect a draft or cancelled event in a published community. Moderator reads are limited to scheduled, live, ended and replay events. |
| `POST .../control-room/:eventId` with `{ kind: "event", action, version }` | Owner/admin start, end or explicitly switch to replay. All lifecycle writes retain L1's role and version checks, event lock and audit. Competing actions from the same version cannot both succeed. |
| `POST .../control-room/:eventId` with `{ kind: "comment", commentId, decision }` | Delegates the decision to L3. The nested decision uses L3's `{ action, rev }`, including its scope, authorization, conflict and audit behavior. `dismiss` closes a comment's open reports and removes it from the report queue without changing the comment. |

The status projection reports whether a live event is due for L1 auto-close. No new scheduler runs. Held and open-report counts and views come from one SQL snapshot, bounded to 20 items per view. Reports group by comment and omit reporter identities and notes. Hosts see no reports about their own comments. L3's restrictive report policy makes the scoped projection the application read path for Live reports. The event projection contains lifecycle metadata and omits the provider identifier. Migration `0183` adds only the scoped definer and a private projection helper, with no table, direct data grant or worker capability.

No notification code ships in this slice. Reminder and started notifications need real C15 kinds, a live-reminder preference, durable scheduling and fan-out, and are left for the notifications slice so the contract does not drift from C15.

The synthetic lifecycle test extends the existing L3 restricted-role harness. It schedules an event, races two authorized starts, inspects and decides held comments and reports, rejects cross-community and unauthorized calls, verifies queue bounds, detects an overdue stream, ends and explicitly switches to replay. It checks state audit and zero Live notification writes or network calls. L1 and C23 protections remain covered. This slice is backend only and does not approve any provider, payment action, real streaming or prayer-data collection.

Not in this slice, beyond the above: the viewers tab and its host-only count, the Operations "Livestream" entry and its registry test, calling L1's auto-close (the projection only flags it), and any UI, so there are no screenshots or browser tests yet.

## Live notices and viewer presence

Migration `0218_community_live_presence` adds a one-time notice when an event first moves from Scheduled to Live. The same transaction inserts one `live` notice per active community member, except the host who started it, through the existing Communities area gate. It carries the event ID and title. This kind is excluded from email enqueue and digest reads. An ended stream cannot be started again (founder decision, 10 Dec 2026): a host schedules a new event instead, so the original start time is kept.

`POST /api/communities/:slug/live/:eventId/heartbeat` accepts a bodyless request from an active member who can view the live event. It returns `{ "recorded": true }` for a stored heartbeat and `{ "recorded": false }` for one inside the 30-second write window. This uses the existing verified-session, origin and Live gates. The owner and admin control-room read includes `viewerCount` on live events. The count is the number of active members with a heartbeat in the last 60 seconds. The member API and moderator control-room read carry no count.

Only the latest timestamp is retained per member and event. The worker-only purge removes timestamps older than 10 minutes in batches of 5,000. Run `npm run communities:purge-live-heartbeats` with the local worker connection and `HARVEST_COMMUNITY_LIVE_HEARTBEAT_PURGE=enabled`. The job defaults off and refuses production. A full batch reports backlog for the next run. No scheduler is enabled by this change.

Before activation: schedule the heartbeat purge (until then, last-seen times stay until the membership is deleted), and load-test the notice fan-out, which inserts one row per active member inside the going-live transaction.
