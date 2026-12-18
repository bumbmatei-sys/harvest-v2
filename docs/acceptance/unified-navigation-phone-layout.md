# Unified navigation: phone layout (founder prototype, 18 Dec 2026)

Stacked on PR #614 (title dropdown). Reuse only; no new kit item and no kit code added. Project detail (summary card, record tabs) is built in PR #616 and is not touched here.

## What changed
- **One-row header** (`app-shell.tsx`): profile menu (avatar), the open destination as the title ("Connect"), bell and search on the right. The section pills drop to their own row directly under it, plain (no capsule); the open pill keeps its fill (`section-pills.tsx`, `tabs7`).
- **Large title with the dropdown** in the screen (`SectionPageMenu`, from #614), now 24px.
- **Floating actions** (`phone-nav.tsx`): the round + on every main screen (`createHere` in the unified phone resolver) and, where the assistant is switched on, a round assistant button beside it. Both sit above the bottom bar on the right.
- **Home Today** (`home/page.tsx`): greeting and date, Needs attention, Today's schedule, My tasks, Recently opened, Ministry analytics (the existing 2x2 `HomeFigures`), Your communities, Quick actions. Today's schedule is today's events; My tasks is the rest of today's focus. Saved Home layouts keep their order; the default order is `defaultBlockOrder` (`homeBlockIds` keeps the database list, drizzle/0236).

## Differences from the founder's prototype
- No Harvest logo in the header: the avatar stays the profile and ministry menu (a swap needs a change to the account menu trigger).
- My tasks has no done count: the server returns open items only; a count needs a server change.
- Today's schedule is not an editable Home block (the database lists six blocks; a seventh needs a migration). It sits above My tasks.
- The Needs attention and My tasks headings also apply on the desktop Home (shared blocks).
- Rows in Needs attention are the existing notification rows (task, mention, event); approvals and messages are not in that feed yet.
- Inbox "All" stays hidden: no page exists for it.
- The assistant button shows only where the assistant is on; it is off in local runs, so it is not in the screenshots.
