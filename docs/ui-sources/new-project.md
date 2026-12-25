# New project on one page (drawings `docs/design/reference/new-project`, founder approved 25 December 2026)

No new kit code. Composed from `BuilderHeader`, `PhoneSheet`, `AppTile`, `InitialsCircle`, `Input`, `NativeSelect`, `RadioGroup`, `Switch`, `Checkbox`, `DatePicker`, `DropdownMenu`, `ConfirmDialog` and `EventCoverPicker`. The page's cards, rows and blue button are in `components/campaigns/drawer-ui.ts`.

The eight type pictures (`components/campaigns/type-picture.tsx`) are the approved drawings themselves, drawn in code: the shapes are generated from the SVG files into `type-picture-shapes.ts`, the colours are `TYPE_PICTURE_STYLES` in the theme registry. They are the type tiles and the cover of a project without a photo (new project page, project lists, drafts, project page). They replace the earlier type art.

Differences from the drawings:

- The type is chosen first on `campaigns/new` (a draft needs one), then the page opens.
- "Leads this project" has no "Change": a draft's owner cannot be changed.
- A department's invitations (leader and members, pending, withdraw) are behind its leader row, in their own drawer.
- "Giving and sign-up" offers the three drawn answers. Account invitations, community discovery and church referrals are shown only when a draft already has them on, so they can be turned off.
- "Tools" lists every tool people are offered today, the ones of the type's template first.
