# Combined inbox server acceptance (PR 1)

The server half of the combined inbox the founder chose on 18 Dec 2026 (layout reference `docs/design/inbox/inbox-reference.html`; the screens are PR 2). Migration `0252_inbox_combined`. **Nothing is activated.** The routes use the same non-production gate and hard-off defaults as the social inbox, so they answer every caller with 404 in production. No message is sent, no provider is called, and the HC-02 activation gates are unchanged and still unapproved.

## What it is

An index of conversations that already live in their own stores, plus the state the founder's inbox needs. Message bodies are never copied.

| Table | Holds | Visibility |
| --- | --- | --- |
| `inbox_conversations` | source pointer, channel, kind, subject, a preview of at most 160 characters, last activity, linked person, shared state (status, assignee, snooze, version) | Owners and admins (Social access). A connected-mailbox row is visible to its mailbox owner alone, even among admins. A link-in-bio row also needs Website access. |
| `inbox_user_state` | the person's star, read position, "marked unread" | that person |
| `inbox_notes` | internal notes. Harvest-only: nothing here is ever passed to a provider port | readers of the conversation; only the author changes or deletes |
| `inbox_drafts` | unsent drafts and compose drafts | their author only |

Social conversations keep their shared state, notes, stars and reads in the existing `social_inbox_*` tables (one source of truth, a CHECK keeps the index row at defaults, a trigger refuses index notes for them). Changing one goes through the existing social service, so versions and rules are unchanged.

## Sources in this PR

| Source | Indexed | How |
| --- | --- | --- |
| Social (`social`) | yes | `POST /inbox/sync` reads `social_inbox_items`. No subject or preview is stored: titles and bodies stay live in the provider read. |
| Link-in-bio messages (`form`) | yes | `POST /inbox/sync` with Website access. Sender name as subject, 160-character preview. Reply options: a note only; there is no outbound path. |
| Connected mailbox (`email`) | yes | `POST /inbox/mail` takes threads the mail screen already listed through the gated mail service: subject and 160-character preview, only for the caller's own mailbox. No new provider call. |
| Community support threads (`support`) | **no, needs a decision** | Support threads carry their own per-community support permission and the app role cannot read the table directly; they are reachable only through `community_support_operate`. Indexing them for every admin would widen access. The schema and reply rules are ready; ingestion waits for a decision on that permission. |
| Team (`team`) | **no, PR 1b** | A minimal internal team threads store (tenant members only, stored messages, no external sending) with its own acceptance doc. The Team tab is empty until it lands. |

## Routes (under `/api/workspaces/[tenantId]/inbox`)

| Route | Contract |
| --- | --- |
| `POST /` | `{ tab, folder, cursor, limit }`. Tabs `all, email, social, harvest, team`; the 15 folders from the founder's list. Keyset cursor; snoozed rows appear only in Snoozed until they wake. Each row carries its reply options. |
| `PATCH /conversations/:id` | `{ version, change }`: star, read, unread, assign, status, snooze. Star and read are per person. Assign, status and snooze are versioned (409 on a stale version). A mailbox thread can only be assigned to its owner; other assignees must be an owner or admin. |
| `GET, POST /conversations/:id/notes` | list and create (and delete your own) internal notes. A social conversation delegates to the social notes. |
| `GET, POST /drafts` | list your drafts; save one (an empty body removes it). Saving never sends. |
| `POST /sync`, `POST /mail` | index maintenance as above. |

Reply options (`src/lib/inbox/model.ts`): email thread → Email reply or Internal note; social DM or story → Private message or note; comment → Public reply, Private message or note; mention → Public reply or note; support thread → Private message or note; team → Team reply or note; link-in-bio message → note only. Options say what the UI may offer. Delivery stays in each source's own gated service, which may still refuse it. This PR adds no sending.

## Privacy

- **New processing surface:** a subject and a 160-character preview of mailbox threads and link-in-bio messages, stored in `inbox_conversations`. Never a body. Removed when the mailbox connection is removed, the social item or form message is deleted (foreign keys cascade), or the person's membership ends.
- **Your data:** "Download my data" adds `inboxDrafts`, `inboxNotes` and `inboxMailIndex` (the person's own drafts, the notes they wrote, and their own mailbox index rows). Existing export keys are unchanged. Erasure: drafts and state are deleted with the membership, the mailbox index with the mailbox connection. Notes someone wrote stay with the ministry with the author shown as the deleted-account tombstone, as `social_inbox_notes` does.
- **Activation:** nothing collects real data in production until the HC-02 gates pass.

## Permissions

`inbox:read` and `inbox:write`, owner and admin, under the Social area (so a Social collaborator holds them as for the social inbox). Mailbox ingest additionally needs the caller's own mailbox, which an owner or admin holds. Another admin sees a mailbox conversation as missing: the neutral 404.

## Evidence

- `tests/integration/inbox-combined.test.ts` (6): RLS, mailbox privacy, 160-character cap, cascade, export keys.
- `tests/integration/inbox-service.test.ts` (7): sync, mailbox privacy, denials, paging, tabs and folders, state changes, social delegation, notes, drafts.
- `tests/integration/launch-gate-roles-inbox.test.ts` (8 route methods) and the inventory in `launch-gate-roles.md`.
- `tests/unit/inbox-model.test.ts`, `tests/unit/permissions.test.ts`.
