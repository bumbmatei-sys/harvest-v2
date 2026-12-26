# Page cards

**Approved drawings** (`docs/design/reference/public-page`). No new kit item: shadcn `Card` and `Progress`, the app's coloured tile (`AppTile`) and the calm cover.

- `rows.tsx`: `CardRows` and `CardRow`, led by `RowIcon`, `RowDate` or `RowPicture` (links, times, places, files, dates, short articles).
- `media-cards.tsx`: `FeatureCard` (words on the picture), `MediaCard` (article, video, event, community, course, download), `FundraiserCard`.
- `word-cards.tsx`: `QuoteCard`, `CountdownCard`.
- Rules held by the components: one link per card (on the title, over the whole card); a button of its own stays above it; titles at most two lines; a fundraiser shows its amount and bar only from five supporters.
- Rules the caller keeps: an event's button is quiet until the person has answered; a video loads after the tap; an author only where the author's page is on; no prices.

## The published page (`/@handle`)

`link-in-bio/page-header.tsx` (cover, share, sheet, picture, name, marks, main buttons) and `bio-view.tsx` draw the public page and the builder's preview from the same drawings, with the cards above. The church, ministry and creator pages keep their old header.
