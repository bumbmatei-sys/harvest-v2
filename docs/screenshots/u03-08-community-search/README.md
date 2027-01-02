# U03-08 Community Search Visual Verification Screenshots

Captured from Draft PR #1387 (`feat/u03-08-community-search`, commit `9adf1bcb8a042483e41273c23edd187535958b24`) on a separate branch (`screenshots/u03-08-community-search`, never merged).

All data shown is synthetic:
- Workspace: `Grace Community Church`
- Published open community: `Lantern Circle` (`slug: lantern-circle`)
- Visible forum post: `Lantern welcome note`
- Search query: `Lantern`

## Files (`deviceScaleFactor: 3`)

| File | Viewport | Color scheme |
| --- | --- | --- |
| `search-390-light.png` | `390×844` | Light |
| `search-390-dark.png` | `390×844` | Dark |
| `search-1440-light.png` | `1440×900` | Light |
| `search-1440-dark.png` | `1440×900` | Dark |

## Automated Checks

- Horizontal overflow: none (`390/390` on phone, `1440/1440` on desktop, both light and dark).
- Tap targets: both hits are `356×59px` (390) and `558×59px` (1440); zero targets under 44px.
- Axe WCAG 2.1 AA: `0` violations across all 4 captures.
