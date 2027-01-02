"use client";
import { sniffImageMime } from "@/lib/files";
import { confirmMedia, isHeic, publicPicturePolicy, storedFilePolicy, uploadOne, type MediaResult, type MediaSend, type MediaTarget } from "@/lib/media-upload";

/** Sent as it is, so never a picture: one could carry where it was taken. */
const documentPolicy = { ...storedFilePolicy, kinds: ["pdf", "text"] } as const;

/**
 * A member's upload to a community, through the shared upload. Every picture is re-made on the device, so where it was taken is not passed on to other
 * members; a PDF or text file is sent as it is. The server checks and scans, and only a ready file is added to a post.
 */
const target = (slug: string): MediaTarget => ({ visibility: "private", grantUrl: `/api/communities/${slug}/files`, confirmUrl: (id) => `/api/communities/${slug}/files/${id}/confirm`, fields: { kind: "attachment" } });

export async function uploadCommunityFile(slug: string, chosen: File, kind: "photo" | "attachment", resume?: string): Promise<MediaResult> {
  const head = new Uint8Array(await chosen.slice(0, 12).arrayBuffer().catch(() => new ArrayBuffer(0)));
  // A HEIC photo chosen as a file goes the picture way too, so it is told about HEIC and not that the type is wrong.
  const picture = kind === "photo" || sniffImageMime(head) !== null || isHeic(head);
  // A refusal of the person (no longer a member, not allowed) is said in the server's words.
  let refusal: string | undefined;
  const send: MediaSend = async (url, body) => {
    const response = await fetch(url, { method: "POST", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    if (response.status === 403 || response.status === 404) refusal = ((await response.clone().json().catch(() => null)) as { error?: string } | null)?.error;
    return response;
  };
  const result = await uploadOne(target(slug), chosen, picture ? publicPicturePolicy : documentPolicy, { resume, send }).catch((): MediaResult => ({ ok: false, problem: "failed", retry: "upload" }));
  return !result.ok && result.problem === "failed" && refusal ? { ...result, message: refusal } : result;
}
/** Asks again about a file that arrived and was still being checked. */
export const checkCommunityFile = (slug: string, fileId: string) => confirmMedia(target(slug), fileId);
