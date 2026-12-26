# Phone UI rework (founder decision, 19 Dec 2026)

Integration branch: `ui-rework`. Every UI-rework PR targets this branch, not `main`. Each still needs the usual
separate reviews and green CI before it merges here. `ui-rework` merges into `main` only once the whole app is
rebuilt, and only with the founder's explicit approval. Bug fixes and non-UI work keep targeting `main`; `main` is
merged into `ui-rework` regularly.

Layout reference: `nav-reference.html` (founder mockup, names replaced with synthetic ones). Rule: "Use everything
as in the layout. No exception." Demo-only scaffolding (local-only saves, "Send in preview", "Nothing is sent")
does not ship; every screen uses the real backend and real permissions.

Decisions:
- Ministry: four destinations Home · Inbox · People · [last-used tool ▾] plus a universal + button. The fourth
  button remembers the last tool and opens the app grid (Projects, Tasks, Calendar, Finance, Giving, Social,
  Newsletter, Forms, Communities, Courses, Store, Events, Docs, Files, Website, Reports), filtered by permissions.
- Personal: Home · Discover · Connect · [last tool ▾] (Bible, Library, Learning, Notes, Saved, Events, Serving,
  Prayer, Churches, Communities, Calendar, Settings) plus +.
- Universal + opens a searchable Create sheet; actions matching the current screen come first.
- Every screen: title (with ▾ switcher) · search · filter chips · content · dock. Other actions behind ••• .
- Home: quick cards (Today, Follow-ups, Messages, Upcoming), then collapsible Favorites, My work, Active projects,
  Recent, Pinned, and Customize Home. Charts move to Finance and Reports.
- Settings: 7 first-level Ministry sections and 8 Personal sections (see `../settings/`); the Settings mockup's
  screens sit one level down.
- Ministry type from onboarding orders the default favorites and tools.

## Missing screens reference (founder, 20 Dec 2026)

`missing-screens-reference.html` is the founder's layout for the 16 screens that did not exist yet:
- Personal: Saved, Prayer, Serving, Churches, Calendar, Connect.
- Quick create: Record gift, Note, New message, Follow-up, Reminder, Invite someone, QR code.
- Settings: Push notifications, Delete ministry, Applications.

The same rules apply: layout 1:1, real data and permissions, shadcn components, and no demo scaffolding.
