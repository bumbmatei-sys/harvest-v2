import { putFile, PutError } from "@/lib/put-file";
import { PictureLimitError, PublicPictureError, type PublicPictureErrorCode, withoutHiddenData } from "@/lib/public-picture";
import { checkFile, pictureSourceMaxBytes, pixelLimit, veryLargePicture, type FileProblem, type MediaPolicy } from "@/lib/media-upload";
import { sha256Hex } from "@/lib/event-cover";
import { normalizeImageFilename, normalizeImageMime } from "@/lib/files";
import { newsletterImageMaxBytes, newsletterImageMaxPixels, newsletterImageMimes } from "./image-limits";

export type ImageProblem = FileProblem | "dimensions" | "rejected" | "decode" | "canvas" | "encode" | "unsupported_output" | "interrupted" | "failed" | "scan";
export type ImagePhase = "preparing" | "uploading" | "verifying";
export type ImageResult =
  | { ok: true; state: "ready" | "scanning"; fileId: string }
  | { ok: false; problem: ImageProblem; fileId?: string; /** Actionable error message from the server response. */ message?: string };
const pictureProblem: Record<PublicPictureErrorCode, ImageProblem> = {
  DECODE: "decode",
  CANVAS: "canvas",
  ENCODE: "encode",
  UNSUPPORTED_OUTPUT: "unsupported_output",
};
type Summary = { id: string; status: "pending" | "uploaded" | "quarantined" | "ready" };
type Grant = { url: string; method: string; headers: Record<string, string> };
const json = async <T>(response: Response) => (await response.json().catch(() => null)) as T | null;
const post = (url: string, body?: unknown) => fetch(url, { method: "POST", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
const base = (tenantId: string) => `/api/workspaces/${tenantId}/newsletter/images`;

async function readErrorMessage(response: Response): Promise<string | undefined> {
  const body = await json<{ error?: unknown; message?: unknown }>(response);
  const raw = typeof body?.error === "string" ? body.error : typeof body?.message === "string" ? body.message : "";
  const text = raw.trim();
  return text ? text.slice(0, 300) : undefined;
}

/** Larger than the limit on either side, read from the browser's own decoder. A file the browser cannot decode is left to the server's checks. */
export async function tooLarge(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const big = bitmap.width > newsletterImageMaxPixels || bitmap.height > newsletterImageMaxPixels;
    bitmap.close();
    return big;
  } catch { return false; }
}

/** Asks the server to verify and scan an uploaded image. Safe to repeat. */
export async function confirmNewsletterImage(tenantId: string, fileId: string): Promise<ImageResult> {
  let response: Response;
  try { response = await post(`${base(tenantId)}/${fileId}/confirm`, {}); } catch { return { ok: false, problem: "interrupted", fileId }; }
  if (!response.ok) {
    const message = await readErrorMessage(response);
    return message ? { ok: false, problem: "failed", fileId, message } : { ok: false, problem: "failed", fileId };
  }
  const file = await json<Summary>(response);
  if (!file) return { ok: false, problem: "failed", fileId };
  if (file.status === "quarantined") return { ok: false, problem: "scan", fileId };
  return { ok: true, state: file.status === "ready" ? "ready" : "scanning", fileId };
}

/** What may be chosen: a phone's photo of any usual size. It is made smaller before it is sent; the server keeps its own, lower limit. */
export const newsletterSourcePolicy = { transform: "public-picture", kinds: ["image"], sourceMaxBytes: pictureSourceMaxBytes, outputMaxBytes: newsletterImageMaxBytes, edge: newsletterImageMaxPixels } as const satisfies MediaPolicy;

/** Check the bytes, re-encode (stripping hidden metadata, shrinking), hash, signed slot, direct PUT with progress, then server verification and scan. The server's limits stay authoritative. */
export async function uploadNewsletterImage(tenantId: string, chosen: File, hooks: { onPhase: (phase: ImagePhase) => void; onProgress: (value: number) => void; signal?: AbortSignal }): Promise<ImageResult> {
  const checked = await checkFile(chosen, newsletterSourcePolicy);
  if (!checked.ok) return { ok: false, problem: checked.problem === "unreadable" ? "rejected" : checked.problem };
  const prepared = checked.file;
  hooks.onPhase("preparing");
  let file: File;
  try { file = await withoutHiddenData(prepared, newsletterImageMaxPixels, { maxBytes: newsletterImageMaxBytes, maxPixels: pixelLimit(prepared.size) }); }
  catch (error) {
    if (error instanceof PictureLimitError) return { ok: false, problem: error.limit === "PIXELS" ? "tooManyPixels" : "outputTooLarge" };
    // The browser does not say why a very large picture would not open or be drawn; a smaller copy is what helps.
    if (await veryLargePicture(prepared)) return { ok: false, problem: "tooManyPixels" };
    if (error instanceof PublicPictureError) return { ok: false, problem: pictureProblem[error.code] };
    return { ok: false, problem: "rejected" };
  }
  const finalMime = normalizeImageMime(file.type);
  if (!(newsletterImageMimes as readonly string[]).includes(finalMime)) return { ok: false, problem: "type" };
  if (file.size < 1 || file.size > newsletterImageMaxBytes) return { ok: false, problem: "outputTooLarge" };
  const finalName = normalizeImageFilename(file.name, finalMime);
  let created: Response, bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
    created = await post(base(tenantId), { name: finalName, mime: finalMime, size: file.size, checksum: await sha256Hex(bytes) });
  } catch { return { ok: false, problem: "interrupted" }; }
  if (!created.ok) {
    const problem: ImageProblem = created.status === 400 ? "rejected" : "failed";
    const message = await readErrorMessage(created);
    return message ? { ok: false, problem, message } : { ok: false, problem };
  }
  const grant = await json<{ file: Summary; upload: Grant }>(created);
  if (!grant) return { ok: false, problem: "failed" };
  hooks.onPhase("uploading"); hooks.onProgress(0);
  try { await putFile(new Blob([bytes], { type: finalMime }), grant.upload, hooks.onProgress, hooks.signal); }
  catch (error) { return { ok: false, problem: error instanceof PutError && error.code === "FAILED" ? "failed" : "interrupted" }; }
  hooks.onProgress(100); hooks.onPhase("verifying");
  return confirmNewsletterImage(tenantId, grant.file.id);
}
