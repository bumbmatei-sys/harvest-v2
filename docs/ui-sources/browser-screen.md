# Office Browser screen redesign (founder, 23 Dec 2026)

Harvest-owned layout of parts already recorded for the Office browser in `docs/ui-sources.md` (`tabs8`, `input-group4`, `button-group15`, `dashboard-dropdown2`, `empty-state17`) plus the shared `Alert`, `EmptyState` and `PhoneDrawer`. No new kit item.

- One band of tabs and address at the top of the sheet; the site, the empty state and the blocked card fill the rest with no outer card.
- Phones: the title reads Browser; the address takes a full row in the search field's look; the tab switcher is the shared drawer at 80% of the screen; the screen ends above the dock.
- A browser window is the Browser's icon; the globe stays Website's.
- Unchanged: the frame's sandbox and no-referrer, Harvest's own address never framed, no search engine, private bookmarks, access rights.

Recorded choice (23 Dec 2026): the dock marks Files while the Browser is open, because the Browser sits under Files on phones.

## Full screen (founder, 23 December 2026)

Browser > ••• > Full screen on phones: the shared `DropdownMenuItem` and `Button` with lucide `MaximizeIcon` / `MinimizeIcon`; no kit code.
