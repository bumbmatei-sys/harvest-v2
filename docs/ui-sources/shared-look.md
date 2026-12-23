## Shared phone look (from the UI review of 22-23 Dec 2026)

- Search fields: 16px on phones, one gap after the icon (the list header rule in `globals.css`; Home's search button too).
- A tool screen's search sits as high as Home's (6px higher than before), so the header band is one height.
- Calendar's list starts as far under its chips as the other lists.
- Empty screens, decided 23 Dec 2026, an exception to the mockup's single look (the founder chose the smiling drawings himself): one `EmptyState` with two forms. First time empty: drawing, title, at most one line, button. Nothing found by a search or filter, or an empty section inside a page: the mockup's 56px icon tile and title, no card. Same distances. Calendar's month cards are its drawing and stay. A tool without a drawing uses the tile.
- No new kit item; the empty Docs list and course resources now compose the shared `EmptyState`.
- Bottom drawers (founder, 23 Dec 2026, supersedes "short forms stay 80%"): `ui/sheet` is as tall as its content up to 80%; with search, a picker or filters (`data-sheet-tall`) it stays at 80%. Once open it only grows.
- Phone keyboard focus: compact buttons, filter chips, ••• and the People star show an outline.
