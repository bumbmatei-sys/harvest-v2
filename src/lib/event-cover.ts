import { coverMimes } from "@/lib/forum";
import { normalizeImageMime } from "@/lib/files";
import { confirmMedia, pictureSourceMaxBytes, publicPicturePolicy, sha256Hex, uploadMany, uploadOne, type MediaHooks, type MediaProblem, type MediaResult, type MediaTarget } from "@/lib/media-upload";

/** Why a cover could not be used, in the words the cover controls have always had. `reason` on the result says it more exactly. */
export type CoverProblem = "type" | "size" | "rejected" | "interrupted" | "failed" | "scan" | "stale";
export type CoverPhase = "preparing" | "uploading" | "verifying";
export type CoverFileState = "ready" | "scanning";
export type CoverUploadResult = { ok: true; state: CoverFileState; fileId: string }
  | { ok: false; problem: CoverProblem; reason: MediaProblem; /** Which part to repeat. */ retry: "upload" | "confirm" | "none"; fileId?: string; /** Perhaps already sent: handed back to the next upload, which asks first. */ resume?: string; /** The server's own sentence for a reached limit; said instead of the problem's. */ message?: string };

export const coverAccept = coverMimes.join(",");
/** What may be chosen; it is made smaller before it is sent, and the server keeps its own, lower limit. */
export const coverMaxMb = pictureSourceMaxBytes / (1024 * 1024);

/**
 * What can be said at once about a chosen picture: that it is empty or far too large, or that it says itself to be something else. A missing or odd type or
 * name is no reason to refuse (phones hand over both); the upload looks at the bytes.
 */
export function coverFileProblem(file: Pick<File, "name" | "type" | "size">): "type" | "size" | null {
  const said = normalizeImageMime(file.type);
  if (said !== "" && said !== "application/octet-stream" && !(coverMimes as readonly string[]).includes(said)) return "type";
  if (file.size < 1 || file.size > pictureSourceMaxBytes) return "size";
  return null;
}
export { sha256Hex };

const words: Record<MediaProblem, CoverProblem> = {
  empty: "size", sourceTooLarge: "size", tooManyPixels: "size", outputTooLarge: "size", type: "type", heic: "type", unreadable: "rejected", rejected: "rejected",
  stale: "stale", quota: "failed", interrupted: "interrupted", failed: "failed", blocked: "scan", room: "failed",
};
const told = (result: MediaResult): CoverUploadResult => {
  if (result.ok) return { ok: true, state: result.state === "ready" ? "ready" : "scanning", fileId: result.fileId };
  const { problem, ...rest } = result;
  return { ...rest, problem: words[problem], reason: problem };
};
/** A cover's own routes keep it private; the page it belongs to decides who sees it. */
const target = (endpoint: string): MediaTarget => ({ visibility: "private", grantUrl: `${endpoint}/cover/uploads`, confirmUrl: (id) => `${endpoint}/cover/uploads/${id}/confirm`, fields: { kind: "cover" } });

/** Asks the server to verify (and scan) an uploaded cover. Safe to repeat: a cover that is still being scanned stays "scanning". */
export const confirmEventCover = async (endpoint: string, fileId: string) => told(await confirmMedia(target(endpoint), fileId));
/** Whole upload of one cover, through the shared upload (media-upload.ts). */
export const uploadEventCover = async (endpoint: string, chosen: File, hooks: MediaHooks & { resume?: string }) => told(await uploadOne(target(endpoint), chosen, publicPicturePolicy, hooks));

/** Several pictures for one place, at most `room` of them; one result each, in the order chosen. One that fails does not lose the others. */
export const uploadEventCovers = async (endpoint: string, chosen: readonly File[], room: number) => (await uploadMany(target(endpoint), chosen, publicPicturePolicy, { room })).map(told);

/** Message key under Events.cover.problems for a response status from the cover routes. */
export const statusProblem = (status: number): CoverProblem => status === 409 ? "stale" : "failed";
