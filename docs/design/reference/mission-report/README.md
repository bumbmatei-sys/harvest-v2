# Mission report: drawing approved by the founder on 25 December 2026

"I approve the images. Build them." Built in three pieces: album, hearts, photos from the trip team.

A mission report is an article with a photo album from a ministry trip. Sample data, synthetic pictures. Open in a browser.

- `phone-light.html`, `phone-dark.html` (390)
- `desktop-light.html`, `desktop-dark.html` (1440)

It uses the article page and editor (`../social/articles-light.html`), the page gallery viewer and the communities' heart reaction.

## Rules shown

- **Reactions only, no comments** (founder, 25 Dec 2026). A heart with a count; tap again to take it back. Signed out: the count shows and a tap asks to sign in. Staff can turn reactions off per article. Counts follow the usual rules.
- "Did everyone named or shown agree?" before publishing.
- Location data is removed from photos.
- Team members add photos to the trip album; staff choose what appears.

## Sizing (read from the code, nothing run)

Reuse:

- Articles: `blog_posts` (draft, schedule, publish, cover, `image_ids`), the article editor and public article page. `image_ids` allows 50 pictures.
- Photos: the files upload (with its picture checks) and public picture addresses; the gallery viewer `components/link-in-bio/blocks/bio-gallery.tsx` (move it to a shared place and add captions).
- Trip project: `campaigns` and its team.
- Heart: the communities' like pattern (`community_likes`: one row per person, tap to toggle). Its table is bound to a community, so articles need their own table with the same rules.
- Public page: the articles block.

New:

- A table for album photos (article, file, order, caption, who added, chosen or not).
- A table for article reactions, and a per-article "reactions on" flag.
- The article's link to a project.
- Location removal: the photo path already re-encodes in the browser to a plain WebP (`src/lib/photo-encode.ts`, `stripWebpMetadata`), which drops it. I found no removal on the general files upload, so album photos must go through the photo path and the server must refuse anything else.
- Team member upload rights: a permission for someone who is on the trip team but not staff (needs its own security review).

Moderation: with no comments there is nothing to report or block. Removing a photo is staff deleting it from the album.

Rough size: three server pieces (album, reactions, team upload) and four screens; two or three pull requests.

## Change by the founder, 25 December: one Articles block

Replaces the drawing's separate card for mission reports (screen 7).

- No separate mission report block. The Articles block shows both, in the same row look; a mission report has a small photo mark with its number of pictures. "Choose" offers both, "Latest 3" takes both by date.
- One extra choice in the block's drawer, "Show": Everything (default), Articles, Mission reports. A missionary can have the block twice, one for each.
- "See all" keeps one page for all, with chips All / Articles / Mission reports, only when both exist.
- "Write an article" and "Mission report" stand together under New; the report starts with the trip and its album. Same editor, same publishing.

The other approved rules stay. Built in #1037.
