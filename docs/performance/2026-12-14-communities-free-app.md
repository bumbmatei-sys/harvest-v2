# Staging: communities, leaving a community, and the free app (14 Dec, evening)

Matei, after PRs 582 to 584 reached staging (deploy at `843d724`, about 20:17 UTC): communities still slow; leaving a community opened his free
personal app instead of the ministry he came from; the free app is very slow. Read from Workers Observability for `harvest-staging`, 20:15 to 20:40 UTC
(290 requests, his phone). CPU is the Worker's CPU time per request.

## What the numbers show

| Request | Fresh server copy (CPU) | Warm copy (CPU) |
|---|---|---|
| Community post, reload | 3.2 s (TTFB 4.8 s, first paint 5.2 s) | not seen warm |
| Community forum, full load | | 0.53 s (TTFB 0.85 s) |
| Community chat, events, messages | | 0.13 to 0.33 s |
| Chat unread check, presence | 2.8 s, 1.5 s | 0.05 to 0.25 s |
| Free app: My communities | 1.5 s (TTFB 2.3 s) | 0.29 s |
| Free app: Discover | 2.8 s | 0.29 to 0.55 s |
| Free app: My learning | 2.6 s | 0.06 to 0.16 s |
| Manifest, Web Vitals report | 1.0 to 2.0 s | 0.02 to 0.09 s |

- **Most of the slowness is still fresh server copies starting** (Phase 8 Step 6 on the roadmap, not built here). In the free app every slow request
  was a fresh copy; warm, its pages answer in 0.06 to 0.55 s and make 4 to 34 database reads.
- **Opening a joined community from the ministry on a phone loaded it twice.** The ministry address rendered the whole community (48 database reads,
  hidden on phones), then the browser was sent to the community's own address with a full page reload (forum: 43 reads, the app's code again).
- **Every community page read the member's access to the community four to six times** (frame, page, warnings, member list, unread and
  moderation counts), three database reads each time.
- **Leaving went to the free app** because the community's back button and Leave always pointed to My communities.

## What changed

- `src/components/communities/community-return.ts`, `src/lib/community-embed.ts`: a community opened from the ministry on a phone remembers, for the
  browser tab, the ministry page it came from (Communities > Joined or Discover). The back button and Leave go there; anywhere else they go to My
  communities as before. Opening the free app forgets it.
- Communities > Joined on a phone opens the community's own address straight away; any other ministry address still forwards a phone, now as an
  in-app navigation instead of a full reload.
- `src/server/community-forum.ts`: the member's view of a community is read once per page render (React's request cache, as `getWorkspace` since
  PR 575). Only a found membership is shared; reads still run under row security and writes through their definers.

Local measurement (`npm run perf:navigation`, community and free app pages added), database reads per screen change:

| Page | Before | After |
|---|---|---|
| Community forum | 43 | 34 |
| Community chat | 50 | 44 |
| Community events | 35 | 29 |
| Community members, messages, about | 31, 36, 30 | 25, 30, 24 |
| Ministry Joined view of a community | 48 | 36 |
| Free app: My communities, Discover, My learning | 34, 7, 4 | unchanged |

On Cloudflare every read of a request is one round trip, so a phone opening a joined community now makes 34 reads and no full reload, where it made
48 + 43 and a reload.
