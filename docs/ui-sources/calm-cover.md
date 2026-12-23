# Calm cover

**Approved drawings, 23 December 2026** (`docs/design/reference/communities`). No kit item: the landscape is copied from the drawings.

- `src/components/cards/calm-cover.tsx` (`CalmCover`): the one cover for a record with no photo. Four variants (`dusk`, `sea`, `sand`, `green`); the same record id always gets the same one. Colours are in `theme-registry.ts` (`CALM_COVERS`); dark mode dims the picture.
- `dusk` is the drawn one. The other three use the same shapes in other colours.
- The reading-plan cover (#886) is a different thing (a title on the palette's art colours) and is not replaced here.
- Never a house, cross, face, animal or cartoon object in a cover.
