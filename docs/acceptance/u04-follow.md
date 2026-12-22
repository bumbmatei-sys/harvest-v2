# Follow ministries, saved community posts, activity feed (U04-02)

Migration `0289_follow_and_saved_posts`. Synthetic data only; nothing is sent and no gate is switched on.

## What a person can do

- **Follow a ministry** from its public page (`/@name/ministry`) when signed in, or from the church sheet under Churches. There is one follow record,
  the existing church follow, now for any ministry with a public page. Churches > Following lists them with Unfollow.
- **Save a community post** from the post's menu. `GET /api/account/saved-posts` lists them for the Saved "Posts" chip (the chip itself is built with
  the Saved screen). Only a reference is kept: someone who leaves or loses access gets "no longer available" and no words; a deleted post leaves the list.
- **Activity**: new public posts, events and courses from followed ministries and replies to them, with All, Ministries and Communities chips and
  "Mark all read". Computed from the public readers when the page opens; no copies, scores, streaks, emails or push.

## Privacy

A follow is private to the person. It creates no contact record, consent or newsletter sign-up. A ministry's owners and admins can read one number,
how many follow (`ministryFollowerTotal`, nothing below five), never who. The line on the ministry's page editor is placed with the editor work. Saved posts and the read marker are in "Download my data" and are erased with the account.

## Limits

- Only things published after the follow began are in the feed. A followed ministry whose page goes offline or unlisted stays in Following as
  "No longer available", with Unfollow.
- Saved posts come 20 at a time (`?offset=`).
- The feed reads the 20 most recently followed ministries, five items of each kind, 50 entries in all.
- A course appears only when the ministry's page lists it (published, opted in and approved for Discover).
- Learning and Notes rows stay under All; their former chips are replaced by Ministries and Communities.

## Checks

`tests/integration/follow-saved-feed.test.ts`, the account role matrix, `your-data-coverage`, `tests/e2e/public-ministry.spec.ts` (follow, feed,
mark read, unfollow at 390 and 1440, light and dark) and `tests/e2e/fa8-free-home-phone.spec.ts` (chips, saving a post).
