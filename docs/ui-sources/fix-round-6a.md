# Fix round 6a (shared)

No new visual pieces: existing shared components only.

- `ui/sheet.tsx`: from 1024px every bottom sheet is a centred dialog (the rule #848 gave the phone-nav sheet), so campaign project options, team and overview sheets no longer stretch across the screen. A caller's own `lg:` classes still win.
- Empty screens use the shared `EmptyState`: Projects (phone and desktop, list drawing), Fundraising on desktop (giving drawing). "Add task" on the empty Tasks page is the main button.
- "More actions" doubled at load: the second one is React's hidden streaming holder, never drawn or tappable; the test now waits for one before tapping.
- One first-time look on Connect's two tabs (Chats and Communities, phone and desktop): drawing, title, at most one line, one button; desktop Communities no longer shows four cards of "none".
- Pickers: `RecordPicker` and `SearchableSelect` take `createNew={{ label, onSelect }}`, a "New …" row that is always there. First user: the project's Linked picker (person, project).
- Empty-state buttons keep one size also inside compact screens (`data-density="comfortable"` on the shared `EmptyState`'s button row).
