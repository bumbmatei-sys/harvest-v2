# App icons: two drawings for approval (26 December 2026)

Draft only, nothing to merge until one version is chosen. The founder asked for bigger, phone-style app icons.

- **A:** one white symbol, large, on a soft vertical gradient in the app's colour.
- **B:** layered coloured objects on a light tile (the calendar shows today's date).
- Both: 60px tile, continuous corners, no card behind it, name under it, one colour per app as today. The open app has a ring and a bolder name.
- Our own drawings (`src/components/phone-nav/app-icon.tsx`), inline SVG, no picture files, no new library.
- The + menu draws a symbol per kind (add person, expense, follow-up, invite, QR, upload, organisation, pipeline); kinds that are an app share its icon.
- Every other coloured tile (Settings rows, lists) takes the same shape and gradient through `AppTile`, with a bolder line symbol for now; filled symbols for those come with the build.
- `AppTile` draws the app icon whenever it is given an app id, so the grid, Home favorites, Create and search match. Row marks that are not apps keep the plain tile.

Draft-only code to remove before any merge: the second version and its `html[data-icon-draft]` switch in `globals.css`, and the `draftExtra` Browser and Booking tiles in `app-dock.tsx`.
