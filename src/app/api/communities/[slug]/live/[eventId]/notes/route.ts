import { communityLiveRoute, liveNotesEtag, readLiveNotes } from "@/server/community-live";

export const runtime = "nodejs";
export const GET = communityLiveRoute<{ slug: string; eventId: string }>(async ({ db, user, params, request }) => {
  const result = await readLiveNotes(db, user, params.slug, params.eventId, false, new URL(request.url).searchParams.get("page"));
  const etag = liveNotesEtag(result), headers = { "Cache-Control": "private, no-cache", ETag: etag };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return Response.json(result, { headers });
}, { write: false });
