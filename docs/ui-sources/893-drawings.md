# Drawings, "option A" (founder, 23 Dec 2026)

No kit item: the founder's approved reference (`docs/design/reference/drawings/`) is copied shape for shape into `src/components/illustration/art/` (33 pictures, same names and `<Illustration>` API, founder exception of 11 Dec 2026 for code-drawn pictures). Differences from the reference: colours are `--pic-*` theme tokens, ids are unique per use, and the shadow's region covers the whole picture so small cards are not clipped. The picture is 148 by 128 units, so it is a little wider than the earlier square.

Second round (same day): Events' empty screen uses the drawing (month cards gone there; Calendar keeps its own); Files is titled "Files" and its first-time screen has no box; empty-state buttons are one size (44px on phones, replacing the 40px People rule of 18 Dec); the unused `--illustration-*` tokens are removed. Built on package 2 (#889), joined into this branch.

`CardsEmptyState` (kit item `empty-state11`: faded grid and tilted cards) is deleted; its three users (Events on phones, lesson resources, the offline check-in screen) use the shared `EmptyState` with a drawing, so the item's provenance entry is removed too.
