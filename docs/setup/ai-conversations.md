# Private assistant conversations

This branch is stacked on `codex/v25-ai-runtime` for the shared, default-off `HARVEST_ASSISTANT` gate. The runtime adapter and conversation stores have separate entry points. A submission persists one message and one queued run. A later orchestration slice will decide if and when to claim it.

## API and ownership

All endpoints are under `/api/workspaces/:tenantId/assistant/conversations`. The workspace segment locates a membership. The verified Better Auth session supplies the actor, and `withTenant` checks the current database membership and `workspace:read` permission, then holds a shared lock on the membership for the transaction. Only owners and admins may use the assistant (founder decision, 1 Dec 2026). Members, viewers, collaborators and guests get the same neutral 404 as a non-member.

| Method and suffix | Input and behavior |
| --- | --- |
| `GET` | Lists up to 25 conversation summaries by recent activity. Optional `cursor` takes the previous page's `nextCursor`. |
| `POST` | Creates a conversation from `{ "title": "..." }`. |
| `GET /:conversationId` | Returns the conversation and up to 25 ordered messages with their parts and source run summaries. Optional `after` takes the previous page's `nextAfter` message position. |
| `PATCH /:conversationId` | Renames from `{ "title": "..." }`. |
| `DELETE /:conversationId` | Erases the conversation and its dependent rows in one transaction. |
| `POST /:conversationId/messages` | Takes `{ "submissionId": "<uuid>", "text": "..." }` and returns the message ID and run summary. |

Routes return a neutral 404 while the assistant gate is closed, before authentication or validation. A valid session without workspace access or with a foreign conversation ID gets a neutral 404. Writes check the origin with the shared site-address helper. Responses are private and non-cacheable. JSON requests are capped at 64 KiB before parsing. Titles are capped at 120 characters and submitted text at 8,192 UTF-8 bytes. Bodies accept only the documented fields. The server supplies role, tenant, ownership, order and timestamps. The list cursor preserves the position at the last response, even if its boundary row is later deleted. Every page still filters by the verified actor and ministry. The list is ordered by live activity: a conversation renamed or sent a message between two page requests moves to the top and is skipped by the remaining pages, so a client that needs a complete view refreshes from the first page. Each person can keep 200 conversations per ministry and submit 60 new messages per rolling hour; further requests get a 429. A retried submission does not count again. The hourly count reads `ai_submission_usage`, a content-free ledger of submission timestamps rooted in the membership: deleting a conversation does not reset it, and the app role can insert and read it but not delete from it. Rows are erased with the membership; a retention job for older rows is a follow-up. A per-person advisory lock serializes creations and submissions so the limits hold under concurrency.

Submission identifiers are unique within each conversation and owner scope. The service locks the conversation during submission, checks for a retry, then inserts the message, part and run atomically. An identical retry returns the original IDs and current run status. A reused identifier with different text gets a 409. Message positions and scoped foreign keys are enforced by PostgreSQL.

## Migration and erasure

The main journal ends at `0168_catalog_followups`, so this branch uses the next number, `0169_ai_conversation_storage`, with a journal timestamp later than 0168. Open PR 324 also proposes 0169 and PR 357 proposes `0221` at journal position 155; whichever lands later must be renumbered from the journal tip at that time, with a fresh snapshot and a timestamp later than the last applied entry, or the migrator will skip it on an upgraded database.

The migration adds five empty tables. `ai_conversations` is rooted in the ministry membership. `ai_messages`, `ai_message_parts` and `ai_runs` link to that root through composite tenant, owner, conversation and message keys. All five tables enable and force RLS. Their `ai_owner` policies require the transaction-local ministry, session actor and a current owner or admin membership for reads and writes. `ai_submission_usage` carries the same policy and an index by person and time for the hourly limit. The restricted `harvest_app` role can select and insert through narrow grants, and can update the title and timestamp and delete at the conversation root. The worker and public roles have no data grants. The migration adds no definer functions or changes to existing approvals or audit grants.

Explicit deletion cascades from the root to messages, parts and runs. Membership deletion also erases that person's history in the affected ministry. A person who rejoins starts with an empty history there. Existing account deletion removes memberships and therefore covers these rows in the same database transaction. Other memberships and people retain their own history. No scheduled retention job is enabled. The founder must approve expiration periods, any retention exceptions, and the account export representation before use with real conversation data. Future durable events, artifacts or caches must join the erasure contract.

## Follow-on contracts

- AI-1c can reserve and reconcile against a stable run ID, person and ministry. The run store currently records status and timestamps. Usage and audit stay separate from transcript content.
- AI-1d can claim a queued run, append assistant messages, add state transitions and bind replay to the same person and ministry. It must recheck membership on every resume. This branch holds no global active conversation, page context, tool state or provider thread ID.
- The ordered message/part model can add allow-listed typed parts and references to separately authorized surfaces, artifacts and action proposals. The first stored kind is text. AI-OS-00 owns the versioned schemas, resolution rules and storage lifecycle for later kinds. Tool results and proposed operations do not enter telemetry, and CRM approvals remain in their existing ledger.

The integration suite exercises actual Better Auth session cookies, six pooled app connections for concurrent submissions, the restricted app and worker roles, and PostgreSQL migration application and reapplication under a restricted migration owner. The sign-in code uses an in-memory sink and synthetic `@example.invalid` addresses.
