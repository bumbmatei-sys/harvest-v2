# U01-03 sign-in and U01-04 brand: acceptance record

Branch `claude/u01-signin-brand`; no migration, no new dependency, no kit item beyond the two already approved for sign-in (`signin-form1`, `dashboard-modal26`).

## What changed

* **Logo:** one shared `HarvestLogo` (plain gold pixel wheat, transparent, no glow) replaces the lucide wheat and the old wheat-with-roots file in every place it appeared (12 files). `public/brand/harvest-logo.png` is deleted.
* **Installed icon:** the blue tile at 192 and 512 ("any"), a full-bleed 512 "maskable" icon and a 180 Apple touch icon, built by `scripts/build-brand-assets.ts` from `docs/design/reference/harvest-logo-concepts/`. The manifest lists the three; `layout.tsx` points the touch icon at the 180 file. The service worker cache list is unchanged (192 and 512).
* **Sign-in:** the placeholder wheat becomes the shared mark; the page has no theme control, a 44px email field and button, and no text under 12px (asserted).

## Not changed

* Themes stay in Settings > Appearance only. No flag or route changes; the unified-menu flag does not touch these pages.
* The sign-in flow (email code, sixth digit signs in, return paths) is as before; `sign-in-kit.spec.ts` still covers it.

## Tests

* `tests/e2e/brand-logo.spec.ts`: sign-in at 390 light and dark (new mark loaded, old file absent, no theme control, 44px targets, text from 12px, no horizontal scroll, axe) and the manifest and icon files (sizes, opaque maskable, 404 for the old logo, declared icons). Screenshots in `BRAND_SHOTS` (not committed).
* Existing sign-in, foundation and account onboarding specs on a production build.
