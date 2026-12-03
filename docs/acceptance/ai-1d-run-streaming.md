# AI-1d reload-safe streaming runs

Turns a queued run (from a submitted message, AI-1b) into an answer that streams to the person and survives a reload or a lost connection. Server only, behind the default-off `HARVEST_ASSISTANT` gate, with the synthetic fake model only. Stacked on AI-1c.

## Endpoints

All under `/api/workspaces/:tenantId/assistant/conversations/:conversationId/runs/:runId`. Owners and admins only (founder decision, 1 Dec 2026); a neutral 404 for anyone else, for another person's run, or while the gate is off. Writes check the origin. Responses are `private, no-store`.

| Method and suffix | Behavior |
| --- | --- |
| `POST /start` | Claims the queued run once and streams its events. Calling it again, or for a run that already started or ended, only replays. |
| `GET /events?after=<sequence>` | Replays the stored events after the given sequence (or from the start) and follows new ones until the run ends. This is the reload and reconnect path. |
| `POST /cancel` | Asks a running run to stop, or cancels a queued run. A finished run is left as it is. |

The stream is newline-delimited JSON (`application/x-ndjson`), an internal format until the AI SDK message format is approved: `{"sequence":n,"type":"text","text":"…"}`, then one terminal `{"sequence":n,"type":"finish","messageId":"…"}` or `{"sequence":n,"type":"error","code":"…"}`. A run that was never started returns `{"type":"status","status":"queued"}`. After 150 seconds the stream ends with `{"type":"pending","after":n}` so the client reconnects from there.

## How it stays safe

- **One run per message, never twice.** Starting locks the conversation and the run, and only a `queued` run is claimed, with a fresh lease token and a usage reservation (AI-1c) in the same transaction. A refused reservation ends the run with an error event and no model call. Concurrent or repeated starts replay the one run.
- **Streamed through the database.** The process that claimed the run writes its text events in order (within 250 ms, sooner for large chunks) and keeps writing after the person's connection drops; the route hands the work to the platform with `after()`. Every reader, including the request that started the run, reads the stored events, so a reload sees exactly what was streamed.
- **Every read and write re-checks access.** Each poll goes through the owner-or-admin membership check. Each write re-checks the membership, the role, the run's state and the lease token. If the person loses access mid-run, writing stops, their usage slot is released and the run is ended as interrupted once its lease lapses.
- **Crashes do not repeat work.** A running run renews a 30-second lease while it writes. If its process stops, the next reader ends it as `interrupted` with a terminal event. It is not retried.
- **One answer at a time per conversation.** Starting a second run while another is running in the same conversation returns 409. The answer is stored as an assistant message (split into parts of at most 8 KiB) and the run records it.
- **Usage.** Settled with the reported usage when the run finishes and its slot released; a failed, cancelled or interrupted run releases its slot and leaves unknown usage to AI-1c's 24-hour rule.
- **Context.** The newest 20 messages up to the run's own message, within 24,000 bytes, plus a fixed system line. The estimate for the reservation is the UTF-8 byte count, an upper bound for text. Pictures and files stay on the main model: no fallback model is configured, and the runtime never moves media to another provider.

## Database (migration `0172_ai_run_streaming`; renumber again at merge if main has moved)

- `ai_runs` gains a lease token and expiry, start, finish and cancel-request times, an error code and the reply message. A guard trigger allows only `queued → running → succeeded | failed | cancelled` or `queued → failed | cancelled`, keeps the identity and lease token fixed, sets every time from the database clock, and freezes finished runs.
- `ai_run_events` holds the ordered events, with the same owner-or-admin RLS policy as the rest of the conversation. It is append-only for the app role; a trigger numbers events from zero without gaps and refuses events for a finished run. Events are erased with their run and conversation.

## Tests

`tests/integration/ai-runs.test.ts` (10 tests, real PostgreSQL, restricted roles, Better Auth sessions, scripted fake model): stream, stored reply and identical replay; three concurrent starts and a repeat produce one answer and one reservation; generation continues after the client disconnects and a reconnect resumes from the last sequence; cancel while running and while queued; queued status and the 409 for a second run; a lapsed lease ends the run as interrupted without a rerun; a run over the usage caps is refused before any model call; other people, members, a foreign origin and the closed gate get nothing; losing access mid-run stops writing and frees the slot; events cannot be changed, deleted or appended after the end, and go with the conversation.

## Not built here

- A live model (AI-1a/AI-1b) and any screen (AI-2 kit approval gate).
- Tool proposals during a run. Plain runs request none, and tool execution stays off.
- Cloudflare: `after()` must map to `waitUntil` on the Worker; verify with the CF-07 work before live use.
- A retention job for old run events; they are erased with the conversation.
