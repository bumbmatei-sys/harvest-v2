## Glass buttons, bottom bar and switchers (founder, 22 Dec 2026)

Library: `glisse` 1.0.2 (MIT, already pinned), only through `src/components/ui/glass.tsx`; loaded after the page is usable (`use-glass.ts`). Reduced motion or transparency, or a chunk that cannot load, keeps the plain look.

- `glass-selection.tsx`: a Glisse `Glass` surface that glides under the chosen item, in the item's own selected fill (so text contrast is unchanged). Used by the app dock (both apps), the community bottom bar, `PillRow`, `ChipRow`, `Tabs` (the mode switcher with it) and single-choice `ToggleGroup`.
- `glass-rim.tsx`: the material over the dock and the round +.
- Ordinary buttons: a CSS light glass look (lit top edge; a soft frost on outline and secondary). Ghost and link buttons and list rows stay plain.
- Joined header buttons (both apps, reader, community): the same kind of light glass in CSS on each segment (lit top edge, hairline, frost). The library material was tried and not used there: it bends the avatar inside its button and cannot follow a segment's two corner sizes.
- Not used: Glisse `TabBar` and `SegmentedControl`. Their items cannot carry our links with prefetch rules, sideways scrolling, per-item menus or the dock's app grid.
- iPhone and other non-Chromium browsers: the library chooses by user agent and draws frost with a lit rim, no refraction. Checked by forcing an iPhone user agent in Chromium (`tests/e2e/glass-safari.spec.ts`): the selection glides, contrast holds, no SVG filter or canvas in the glass. **A check on a real iPhone is still open** (no WebKit browser in the build environment).
