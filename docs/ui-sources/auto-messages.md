# Automatic message, phone

Built to the founder's drawing (`docs/design/reference/social`, frame "Automatic message"). No new kit items.

| Piece | Source |
| --- | --- |
| Top bar (back, name, state, menu) | shared `PhoneDetailHeader` and `PhoneRoundButton`; menu is the shared `DropdownMenu` |
| Four rows | shared `Card` with the shared coloured `AppTile` |
| Row sheets | shared `ResponsivePanel` holding the editor's own steps, unchanged |
| "Try it" card | Harvest composition on theme tokens; opens the existing test drawer |
| Main button | shared `Button` (blue) |

Differences from the drawing: the "Sending is switched off" bar stays while sending is off; "Limits and hours" names the hours mode (the hours themselves are set per account); a new or changed message shows "Create rule" or "Save rule" before "Turn on"; turning on still goes through the review.

Below 1024px only. The desktop editor is unchanged (no desktop drawing).
