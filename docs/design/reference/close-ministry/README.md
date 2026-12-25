# Close a ministry (U10-10)

**Approved by the founder on 25 December 2026.** Build them as drawn. The erase job stays switched off until its own separate yes. Rules: `docs/plans/u10-10-delete-a-ministry.md`.

`close.html?s=` (sample data; `&theme=dark` for dark).

| Step | Phone (390) | Computer (1440) |
| --- | --- | --- |
| 1. Settings row, owner only | `row` | `drow` |
| 2. What stops today, what stays until day 30, what is kept by law | `what` | `dwhat` |
| 3. Sign in again, type the name, one red button | `again`, `confirm` | `dconfirm` |
| 4. The ministry while closing, "Keep this ministry" | `closing`, `keep` | `dclosing` |
| 5. What a member sees | `member` | `dmember` |
| 6. After keeping it | `kept` | `dkept` |

Notes for building:

- Same look as account deletion (fresh sign-in, typed confirmation) and the missing-screens drawings. Shared parts only.
- Computer: steps 1 to 3 in the Settings window; 4 to 6 as their own screens.
- The date is always the real erasing day (30 days after closing).
- Keeping the ministry asks for a fresh sign-in only, no typed name: undoing is easy. This replaces the plan's "Undo" line.
- "Export ministry data" is today's row (people and organisations files). The screens do not promise a full export.
- "Put back" and "Link again" are one at a time; nothing is restored or reconnected by itself.
- The five drawings (page with calendar, hourglass, Bible and note, page with a check, lock) follow the approved set in `../drawings`: use the shared illustration parts and `--pic-*` tokens.
- "What happens" is a timeline: stops today, 30 days to change your mind, erased for good. On the phone it scrolls under the fixed button.
- "Days left" counts calendar days in the ministry's time zone.
- Instagram and other networks use the app's own logo component.
