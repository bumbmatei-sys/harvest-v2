# Visual Verification Screenshots — U03-10 Phone Search & Task Filters

Captured on a separate, **never-merged** screenshots branch (`screenshots/u03-10-phone-search-filters`) from Draft PR #1417 (`feat/u03-10-phone-search-filters`, commit `745dc057f5e9177cb568a1e47625405a2ef3a704`).

- Viewport: `390×844` (`deviceScaleFactor: 3`), light & dark themes, reduced motion.
- Server: `scripts/e2e-server.ts` with synthetic data only (no real user/production data).

## Captured Files (16 PNGs)

### 1. Follow-up header + search
- `follow-up-header-390-light.png` / `follow-up-header-390-dark.png`
- `follow-up-search-hits-390-light.png` / `follow-up-search-hits-390-dark.png`
- `follow-up-search-empty-390-light.png` / `follow-up-search-empty-390-dark.png`

### 2. Volunteers header + search
- `volunteers-header-390-light.png` / `volunteers-header-390-dark.png`
- `volunteers-search-hits-390-light.png` / `volunteers-search-hits-390-dark.png`
- `volunteers-search-empty-390-light.png` / `volunteers-search-empty-390-dark.png`

### 3. Tasks header + open filter menu (`TaskMoreSheet`)
- `tasks-header-390-light.png` / `tasks-header-390-dark.png`
- `tasks-filter-menu-390-light.png` / `tasks-filter-menu-390-dark.png`

## Visual & Measurement Findings

- **Overflow:** `390/390` (0 horizontal overflow) across all 16 captures, including the open Tasks filter sheet (`sheetScrollHeight: 592`, `sheetClientHeight: 592`, no horizontal overflow).
- **Tap targets:** 0 targets under `44px` inside `[data-shell-content]` on Follow-up, Volunteers, and Tasks headers. Inside `TaskMoreSheet`, all visible controls are `44–56px` tall (`Back` 44px, `Add task` 49px, `Task lists` 56px, sort rows 49px, selects 48px).
- **Contrast & light/dark:** Strong legibility and consistent surfaces/borders across light and dark modes for all three screens and empty states.
- **`[SHOULD-FIX]` Volunteers search shows double clear `×` icons** when non-empty (`volunteers-search-hits-390-{light,dark}.png`, `volunteers-search-empty-390-{light,dark}.png`): the browser's native `type="search"` cancel icon renders beside the custom Lucide `<X>` `InputGroupButton`. Hiding `::-webkit-search-cancel-button` resolves this.
- **`[SHOULD-FIX]` Tasks filter sheet selects have uneven widths** (`tasks-filter-menu-390-{light,dark}.png`): `Filter by assignee` (`161×48px`), `Filter by due date` (`145×48px`), and `Filter by link` (`229×48px`) render as content-sized pills instead of full-width (`356px`) controls inside `TaskMoreSheet`. Applying `[&_[data-slot=native-select-wrapper]]:w-full` on the `TaskMoreSheet` filter container (matching the non-unified `Sheet`) aligns them cleanly.
- **`[NIT]` Follow-up search has no inline clear (`×`) button** when text is entered.
- **Capture note:** In `volunteers-header-390-light.png`, the portaled phone header title (`Volunteers`) and `•••` button had not finished hydrating at capture time; `volunteers-header-390-dark.png` and all other Volunteers captures display them normally.
