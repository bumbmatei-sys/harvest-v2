# Street map tiles in production

**Staging (founder, 23 Dec 2026):** the free version, the whole world up to zoom 10 (about 3.8 GB), in the private bucket `harvest-staging-map`. Zoom 14 comes later. Nothing is set up for production.

1. Run **Map tiles upload (staging)** by hand from `main` with a build date (`.github/workflows/map-tiles-upload.yml`). It makes `streets-<yyyy-mm>.pmtiles` and never overwrites a file.
2. Set `CF07_STAGING_MAP_FILE` in `cloudflare/staging.json` to that name and merge to `main`.
3. Run **Cloudflare staging** (deploy). The build then points the map at `/map/tiles/<file>`, and the Worker answers it from the bucket (`src/worker/map-tiles.ts`).

The upload signs in to R2 with the existing `CLOUDFLARE_API_TOKEN` (no new secret), which needs R2 write rights on the bucket.

The app draws OpenStreetMap vector tiles (Protomaps format) in its own colours from **one PMTiles file on our own storage behind our own address**. Until a file is named, `NEXT_PUBLIC_MAP_TILES` is unset and the map is a plain ground with pins.

## What it needs

| Piece | Detail |
| --- | --- |
| Storage | One R2 bucket holding the file (for example `streets-2027-01.pmtiles`). |
| Address | A route on our own origin, for example `/map/tiles/<file>`, so there is no third party, key or CORS rule. |
| Worker | Answers `Range` requests from R2 (`get` with a range), returns `206`, `Content-Range`, `Accept-Ranges: bytes`, `ETag` and a long `Cache-Control`; anything without a range is refused, so nobody downloads the whole file. |
| Setting | `NEXT_PUBLIC_MAP_TILES` set to that address (read at build time, so changing it needs a build). |

## Size and cost

Whole world, measured with `pmtiles extract --dry-run` on the 21 Dec 2026 build:

| Highest zoom | What it shows | File | R2 storage a month (about $0.015 per GB) |
| --- | --- | --- | --- |
| 10 | towns and main roads | 3.8 GB | free tier (10 GB) |
| 12 | most streets | 18 GB | about $0.27 |
| 14 | every street | 70 GB | about $1.05 |
| 15 | every street and building, closest | about 140 GB (the published build) | about $2.10 |

Recommendation: **zoom 14 for the whole world**. The map stays sharp closer in (vector tiles are stretched), for half the storage of zoom 15.

Reading: R2 charges no egress; reads are about $0.36 per million, with 10 million a month free. One opened map is a few dozen range reads. Check current prices at https://developers.cloudflare.com/r2/pricing before deciding. Worker requests are billed on the Workers plan.

## Updating

Protomaps publishes a new build daily. Monthly or quarterly is enough for churches:

1. On a machine with disk space, `pmtiles extract https://build.protomaps.com/<date>.pmtiles streets-<yyyy-mm>.pmtiles --maxzoom=14`.
2. Upload it under a new name (never overwrite a file that is being read by range).
3. Point the setting at the new name, build, check a few places, then delete the file before the previous one.

## Caching

The file name changes with each version, so ranges can be cached for a year. Cloudflare's edge cache does not hold single objects of this size, so the Worker caches **each range answer** (Cache API, keyed by file name and range); browsers cache them too. If reads ever cost enough to matter, the next step is the Protomaps Worker that serves `/{z}/{x}/{y}` tiles from the same file.

A byte range says roughly which area someone is looking at, so the Worker **must not log the `Range` header**.

**Before production:** check what Workers Logs keeps per request, and turn invocation logs off (`observability.logs.invocation_logs = false`) or leave the Range header out. Request logs (which part of the map was viewed) must be settled before production.

## Licence

OpenStreetMap data is ODbL: keep the "© OpenStreetMap contributors" credit and see `docs/third-party-licenses.md`.
