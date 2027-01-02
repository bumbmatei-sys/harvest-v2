# U03-11 Computer Builder — Visual Verification Screenshots (PR #1416)

Captured from branch `feat/u03-11-computer-builder` at commit `c4e3b4e9b67fedd85bb213c0a8f9547315f661d0` using synthetic data only (`Oakridge Fellowship`, form `Sunday Visitor Card`).

This branch (`screenshots/u03-11-computer-builder`) is **for visual review only — do not merge**.

## Capture Setup

- Runner: `scripts/e2e-server.ts` (Playwright, `deviceScaleFactor: 3`)
- Chromium: `/opt/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell`
- Form created via `POST /api/workspaces/:tenantId/crm/forms` with `{ template: "visitor", destination: { type: "people" } }` and renamed to `Sunday Visitor Card` (saved draft state).
- Zero `pageerror` events.

## Files (8 PNGs + README)

| File | Viewport | DPR | Color scheme | View |
| --- | --- | --- | --- | --- |
| `build-1440-light.png` | `1440×900` | `3` | Light | Computer Build view |
| `build-1440-dark.png` | `1440×900` | `3` | Dark | Computer Build view |
| `settings-end-1440-light.png` | `1440×900` | `3` | Light | Computer Settings view scrolled to End page |
| `settings-end-1440-dark.png` | `1440×900` | `3` | Dark | Computer Settings view scrolled to End page |
| `more-menu-1440-light.png` | `1440×900` | `3` | Light | Computer open `…` menu (Build tab) |
| `more-menu-1440-dark.png` | `1440×900` | `3` | Dark | Computer open `…` menu (Build tab) |
| `more-menu-390-light.png` | `390×844` | `3` | Light | Phone open `…` menu |
| `more-menu-390-dark.png` | `390×844` | `3` | Dark | Phone open `…` menu |

## Visual & Layout Findings

- **Overflow:** `scrollWidth === innerWidth` on all 8 captures (`1440` desktop, `390` phone). Zero horizontal overflow.
- **Streamlined Build bar:** `[data-page-rail]` is absent (`0`), and both `0 responses` and the `Draft` badge are hidden on the Build tab for a draft (`0`). Undo/Redo buttons are removed from the header and live inside the `…` menu.
- **Settings End page:** `[data-end-page]` renders inside the right-hand Settings rail (`318×161`) between *After submitting* and *Submission settings* with `Thank you, {name}`, body copy, and `Insert name` button in both light and dark modes.
- **Tap targets:** Desktop `…` trigger (`[data-form-more-desktop]`): `44×44`. Phone `…` trigger (`[data-form-more]`): `44×44`. Menu items: `214×44` each except *Add Sunday Visitor Card to favorites* (`214×52` due to wrapping).
- **Menu bounds:** Desktop menu `x:1182..1406, y:190..472` (34px right margin). Phone menu `x:154..378, y:56..470` (12px right margin).
- **Contrast & light/dark:** Both light and dark modes are legible with clear active/disabled states (`Redo` and unpublished `Copy link` properly dimmed).
- **Polish items noticed:**
  1. **Menu label wrapping (`more-menu-{1440,390}-{light,dark}.png`):** Reusing `row.favorite` (`Add {title} to favorites`) wraps to 2 lines (`52px` tall) inside the `w-56` menu and will grow taller for longer form titles. Consider a concise menu label (`Add to favorites` / `Remove from favorites`).
  2. **Dark mode borderless input fill (`build-1440-dark.png`, `settings-end-1440-dark.png`):** On desktop (`lg+`), the borderless title, description, and end-page inputs retain a subtle dark rectangular fill (`max-lg:dark:bg-transparent` only clears it below `lg`). Functional and readable, minor visual mismatch with light mode.
