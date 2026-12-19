# UI rework R2: Home bodies (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (layout reference; every tap opens the real screen, no stub sheets).

## Delivered
- Ministry Home body: quick cards (tasks today and overdue, follow-ups assigned to me, unread messages, upcoming events), collapsible Favorites, My work (real complete), Active projects, Recent, Pinned, Customize Home, onboarding's saved-draft row.
- Personal Home body: verse of the day with save (the Bible's own bookmark), Favorites, Continue learning, My communities (unread), Upcoming events, Recently saved, Customize Home.
- Messages unread: community chat and DMs in the ministry's joined communities plus the social inbox, each only where the member may read it.
- Edit Home UI removed (both flag states). Legacy, kept: `home_layouts` data (0236), `home-layout` route, `src/server/home-layout.ts`, `src/lib/home-layout.ts`.
- No migration, no new API route.

## Not saved yet
Favorites and folded groups last for the page lifetime only. They are saved per person once the shell store (#637, migration 0263) is wired into `src/components/home/home-prefs.ts`.

## Evidence
e2e `r2-ministry-home`, `r2-personal-home` (390 px, axe light and dark, 44 px targets, no text under 12 px); unit `home-apps`; integration `home-body`.
