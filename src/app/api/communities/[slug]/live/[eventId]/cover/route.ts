import { communityLiveRoute, liveCoverFile } from "@/server/community-live";
import { AccessError } from "@/server/permissions";
import { imageStorage } from "@/server/storage";
import { message } from "@/i18n/messages";

export const runtime = "nodejs";
/** The livestream's cover as an image address (`<img src>`): a redirect to a one-minute signed address, for whoever may see the stream. */
export const GET = communityLiveRoute<{ slug: string; eventId: string }>(async ({ db, user, params }) => {
  const file = await liveCoverFile(db, user, params.slug, params.eventId);
  if (!file) throw new AccessError(404, message("Errors.fileNotFound"));
  const url = await imageStorage(user)().presignDownload(file.key, file.name, { inlineImage: file.mime });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=45" } });
}, { write: false });
