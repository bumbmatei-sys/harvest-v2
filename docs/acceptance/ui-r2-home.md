# UI rework R2: Home bodies (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (layout reference; every tap opens the real screen, no stub sheets).

## Delivered
- Ministry Home body: quick cards (tasks today and overdue, follow-ups assigned to me, unread messages, upcoming events), collapsible Favorites, My work (real complete), Active projects, Recent, Pinned, Customize Home, onboarding's saved-draft row.
- Personal Home body: verse of the day with save (the Bible's own bookmark), Favorites, Continue learning, My communities (unread), Upcoming events, Recently saved, Customize Home.
- Messages unread: community chat and DMs in the ministry's joined communities plus the social inbox, each only where the member may read it.
- Edit Home UI removed (both flag states). Legacy, kept: `home_layouts` data (0236), `home-layout` route, `src/server/home-layout.ts`, `src/lib/home-layout.ts`.
- No migration, no new API route.

## Saved per person
Favorites and folded groups are saved per person through the shell store (migration 0263): ministry Home via `PUT /api/workspaces/:id/home-layout/favorites` (`favorites` and `collapsedGroups`, read back with `getHomeLayout`), personal Home via `GET/PUT /api/account/home-prefs`. Initial pins come from the store, else the ministry type's defaults (`defaultFavorites`) or the personal defaults. The app list is the phone grid's (`phone-apps.ts`); tile colours are the shared `--hv-tile-*` tokens.

## Evidence
e2e `r2-ministry-home`, `r2-personal-home` (390 px, axe light and dark, 44 px targets, no text under 12 px, favorites and folded groups kept after a reload); unit `phone-tiles`, `home-prefs-input`; integration `home-body` (counts, saves).
