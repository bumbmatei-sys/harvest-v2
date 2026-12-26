# App icons: two drawings for approval (26 December 2026)

Draft only, nothing to merge until one version is chosen. The founder asked for bigger, phone-style app icons.

The founder chose version B with changes (26 December 2026):

- Shape: one soft superellipse everywhere (`src/components/phone-nav/tile-shape.ts`).
- Tile: near-black in dark mode, white in light mode, each with a hairline rim.
- Colours: vivid system-like colours as theme tokens `--hv-icon-*` (`theme-registry.ts`); the calendar shows the weekday in red and today's date.
- 60px tile, no card behind it, name under it. The open app has a ring and a bolder name.
- Our own drawings (`src/components/phone-nav/app-icon.tsx`), inline SVG, no picture files, no new library.
- The + menu draws a symbol per kind (add person, expense, follow-up, invite, QR, upload, organisation, pipeline); kinds that are an app share its icon.
- Every other coloured tile (Settings rows, lists) takes the same shape and gradient through `AppTile`, with a bolder line symbol in the row's colour for now.
- `AppTile` draws the app icon whenever it is given an app id, so the grid, Home favorites, Create and search match. Row marks that are not apps keep the plain tile.

Draft-only code to remove before any merge: the `draftExtra` Browser and Booking tiles in `app-dock.tsx`.
