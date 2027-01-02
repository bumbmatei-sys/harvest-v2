# U03-11 Form Media Visual Verification Screenshots

Captured from commit `7aa361036fc2865a636f93afd2e60add8a0037e6` (`feat/u03-11-form-media`, Draft PR #1391) at `deviceScaleFactor: 3` using the repository's embedded Postgres, mock S3 storage, and real `ImageSlot` upload / anonymous `/api/f/<slug>/media/<kind>` serving flow with synthetic data only.

> This branch (`screenshots/u03-11-form-media`) is for visual review only and must never be merged.

| File | Screen | Viewport | Mode | Scale | Resolution |
| --- | --- | --- | --- | --- | --- |
| `settings-360-light.png` | Form editor Settings tab | 360×800 | Light | 3x | 1080×2400 |
| `settings-360-dark.png` | Form editor Settings tab | 360×800 | Dark | 3x | 1080×2400 |
| `settings-390-light.png` | Form editor Settings tab | 390×844 | Light | 3x | 1170×2532 |
| `settings-390-dark.png` | Form editor Settings tab | 390×844 | Dark | 3x | 1170×2532 |
| `settings-430-light.png` | Form editor Settings tab | 430×932 | Light | 3x | 1290×2796 |
| `settings-430-dark.png` | Form editor Settings tab | 430×932 | Dark | 3x | 1290×2796 |
| `settings-1440-light.png` | Form editor Settings tab | 1440×900 | Light | 3x | 4320×2700 |
| `settings-1440-dark.png` | Form editor Settings tab | 1440×900 | Dark | 3x | 4320×2700 |
| `published-360-light.png` | Published `/f/<slug>` | 360×800 | Light | 3x | 1080×2400 |
| `published-360-dark.png` | Published `/f/<slug>` | 360×800 | Dark | 3x | 1080×2400 |
| `published-390-light.png` | Published `/f/<slug>` | 390×844 | Light | 3x | 1170×2532 |
| `published-390-dark.png` | Published `/f/<slug>` | 390×844 | Dark | 3x | 1170×2532 |
| `published-430-light.png` | Published `/f/<slug>` | 430×932 | Light | 3x | 1290×2796 |
| `published-430-dark.png` | Published `/f/<slug>` | 430×932 | Dark | 3x | 1290×2796 |
| `published-1440-light.png` | Published `/f/<slug>` | 1440×900 | Light | 3x | 4320×2700 |
| `published-1440-dark.png` | Published `/f/<slug>` | 1440×900 | Dark | 3x | 4320×2700 |

## Job 1 Visual Verification Screenshots (`job1/`)

Captured from commit `d968c0aaaf1d36a7d90f7ab64762e4729ff5bf0a` (`feat/u03-11-form-media`, Draft PR #1391) at `deviceScaleFactor: 3` using `scripts/e2e-server.ts` (embedded Postgres, mock S3 storage, real `ImageSlot` uploads, anonymous `/api/f/<slug>/media/<kind>` serving, and direct DB deletion of the cover row from `public.files`) with synthetic data only.

| File | State | Viewport | Mode | Scale | Resolution |
| --- | --- | --- | --- | --- | --- |
| `job1/settings-both-390-light.png` | Settings with both pictures | 390×844 | Light | 3x | 1170×2532 |
| `job1/settings-both-390-dark.png` | Settings with both pictures | 390×844 | Dark | 3x | 1170×2532 |
| `job1/settings-both-1440-light.png` | Settings with both pictures | 1440×900 | Light | 3x | 4320×2700 |
| `job1/settings-both-1440-dark.png` | Settings with both pictures | 1440×900 | Dark | 3x | 4320×2700 |
| `job1/settings-deleted-390-light.png` | Settings after cover row deleted | 390×844 | Light | 3x | 1170×2532 |
| `job1/settings-deleted-390-dark.png` | Settings after cover row deleted | 390×844 | Dark | 3x | 1170×2532 |
| `job1/settings-deleted-1440-light.png` | Settings after cover row deleted | 1440×900 | Light | 3x | 4320×2700 |
| `job1/settings-deleted-1440-dark.png` | Settings after cover row deleted | 1440×900 | Dark | 3x | 4320×2700 |
| `job1/published-with-cover-390-light.png` | Published `/f/<slug>` with cover | 390×844 | Light | 3x | 1170×3525 |
| `job1/published-with-cover-390-dark.png` | Published `/f/<slug>` with cover | 390×844 | Dark | 3x | 1170×3525 |
| `job1/published-with-cover-1440-light.png` | Published `/f/<slug>` with cover | 1440×900 | Light | 3x | 4320×3576 |
| `job1/published-with-cover-1440-dark.png` | Published `/f/<slug>` with cover | 1440×900 | Dark | 3x | 4320×3576 |
| `job1/published-no-cover-390-light.png` | Published `/f/<slug>` without cover (fallback preset) | 390×844 | Light | 3x | 1170×3525 |
| `job1/published-no-cover-390-dark.png` | Published `/f/<slug>` without cover (fallback preset) | 390×844 | Dark | 3x | 1170×3525 |
| `job1/published-no-cover-1440-light.png` | Published `/f/<slug>` without cover (fallback preset) | 1440×900 | Light | 3x | 4320×3576 |
| `job1/published-no-cover-1440-dark.png` | Published `/f/<slug>` without cover (fallback preset) | 1440×900 | Dark | 3x | 4320×3576 |

### Visual Findings (`d968c0aa`)

- **Settings with both pictures (`settings-both-*`):** Both cover and logo load cleanly at 3x in both light/dark and 390/1440 viewports (and in the desktop live preview). No horizontal overflow.
- **Published form with cover (`published-with-cover-*`):** Custom cover and logo render cleanly for anonymous visitors at 390 and 1440 in both light and dark modes.
- **Published form without cover (`published-no-cover-*`):** After deleting the cover row from `public.files`, `hasCover` evaluates to `false` cleanly — no cover `<img>` is rendered, zero 404s occur, the built-in layered-hills preset displays cleanly, and the logo continues to load (`200 image/jpeg`, 512×512).
- **Settings after deleted cover (`settings-deleted-*`):** Both the Cover `ImageSlot` and the desktop live `VisitorForm` preview show a browser broken-image icon (`naturalWidth: 0`) because `/api/workspaces/.../crm/forms/.../media/cover?f=<deleted-id>` returns `404` and neither component handles `onError` fallback. The valid logo stays intact (`200 image/jpeg`) and the "Change cover" button remains usable.
