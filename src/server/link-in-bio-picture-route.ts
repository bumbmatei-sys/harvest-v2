import { message } from "../i18n/messages";
import { bioRoute } from "./link-in-bio-route";
import { getBioPhotoUrl, type BioImageKind } from "./link-in-bio-photo";
import { imageStorage } from "./storage";

/** The bytes of the page's own picture from our own address, so the editor can adjust it: the storage only takes uploads from a browser. Same rights as showing it. */
export const bioPictureRoute = (kind: BioImageKind) => async (request: Request, context: { params: Promise<{ tenantId: string }> }) => {
  const answer = await bioRoute<{ tenantId: string }>(({ db, user, params }) => getBioPhotoUrl(db, user, params.tenantId, imageStorage(), kind), false)(request, context);
  if (!answer.ok) return answer;
  const { url } = await answer.json() as { url: string };
  const stored = await fetch(url, { cache: "no-store" });
  const type = stored.headers.get("content-type") ?? "";
  if (!stored.ok || !stored.body || !["image/jpeg", "image/png", "image/webp"].includes(type)) return Response.json({ error: message("Errors.fileNotFound") }, { status: 404 });
  return new Response(stored.body, { headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "attachment" } });
};
