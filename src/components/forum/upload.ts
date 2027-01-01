"use client";
import { sniffImageMime } from "@/lib/files";
import { confirmMedia, publicPicturePolicy, storedFilePolicy, uploadOne, type MediaResult, type MediaTarget } from "@/lib/media-upload";

/**
 * A member's upload to a community, through the shared upload. Every picture is re-made on the device, so where it was taken is not passed on to other
 * members; a PDF or text file is sent as it is. The server checks and scans, and only a ready file is added to a post.
 */
const target = (slug: string): MediaTarget => ({ visibility: "private", grantUrl: `/api/communities/${slug}/files`, confirmUrl: (id) => `/api/communities/${slug}/files/${id}/confirm`, fields: { kind: "attachment" } });

export async function uploadCommunityFile(slug: string, chosen: File, kind: "photo" | "attachment", resume?: string): Promise<MediaResult> {
  const picture = kind === "photo" || sniffImageMime(new Uint8Array(await chosen.slice(0, 12).arrayBuffer().catch(() => new ArrayBuffer(0)))) !== null;
  return uploadOne(target(slug), chosen, picture ? publicPicturePolicy : storedFilePolicy, { resume }).catch((): MediaResult => ({ ok: false, problem: "failed", retry: "upload" }));
}
/** Asks again about a file that arrived and was still being checked. */
export const checkCommunityFile = (slug: string, fileId: string) => confirmMedia(target(slug), fileId);
