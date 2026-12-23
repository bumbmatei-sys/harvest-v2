# Desktop frame (founder, 22 Dec 2026)

Layout reference: Shadcn UI Kit `@shadcnuikit/dashboard-page-layout1`, approved 22 Dec 2026. No kit code is copied: the frame is Harvest CSS (`data-app-frame` in `src/app/globals.css`) on the existing shadcn sidebar in the ministry, personal and community shells. From 1024px the sidebar has no box and sits on `--hv-header`; the page is one sheet with 20px corners and a 10px gap. The community chat view keeps its old full-height layout.

The rail (personal and community shells, `src/components/shell/icon-rail.tsx`, kit record unchanged) uses the phone's rounded icons where the phone has one, one soft highlight instead of the filled circle, and a More menu (shadcn dropdown) for what does not fit. The account button holds Profile and Sign out (shadcn dropdown, no kit code). `src/components/shell/app-frame.tsx` is the one frame component of both apps.

Ministry menu (`ministry-header.tsx`, `desktop-search.tsx`): Harvest compositions of the existing ministry switcher (dashboard-dropdown7 record), the phone's mark and search results, and shadcn `Command` in a `Dialog`; no new kit code.
