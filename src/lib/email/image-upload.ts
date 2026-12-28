import { putFile, PutError } from "@/lib/put-file";
import { PublicPictureError, type PublicPictureErrorCode, withoutHiddenData } from "@/lib/public-picture";
import { sha256Hex } from "@/lib/event-cover";
import { normalizeImageFilename, normalizeImageMime, sniffImageMime } from "@/lib/files";
import { newsletterImageMaxBytes, newsletterImageMaxPixels, newsletterImageMimes, newsletterImageProblem } from "./image-limits";

export type ImageProblem = "type" | "size" | "dimensions" | "rejected" | "decode" | "canvas" | "encode" | "unsupported_output" | "interrupted" | "failed" | "scan";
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

async function resolveNewsletterImage(chosen: File): Promise<File | null> {
  const header = new Uint8Array(await chosen.slice(0, 12).arrayBuffer());
  const sniffed = sniffImageMime(header);
  if (!sniffed || !(newsletterImageMimes as readonly string[]).includes(sniffed)) return null;
  const name = normalizeImageFilename(chosen.name, sniffed);
  if (chosen.type === sniffed && chosen.name === name) return chosen;
  return new File([chosen], name, { type: sniffed, lastModified: chosen.lastModified });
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

/** Check, sniff/normalize, re-encode (stripping hidden metadata and downscaling >4000px), hash, signed slot, direct PUT with progress, then server verification and scan. The server's limits stay authoritative. */
export async function uploadNewsletterImage(tenantId: string, chosen: File, hooks: { onPhase: (phase: ImagePhase) => void; onProgress: (value: number) => void; signal?: AbortSignal }): Promise<ImageResult> {
  const early = newsletterImageProblem(chosen);
  if (early) return { ok: false, problem: early };
  let prepared: File | null;
  try { prepared = await resolveNewsletterImage(chosen); }
  catch { return { ok: false, problem: "rejected" }; }
  if (!prepared) return { ok: false, problem: "type" };
  hooks.onPhase("preparing");
  let file: File;
  try { file = await withoutHiddenData(prepared, newsletterImageMaxPixels); }
  catch (error) {
    if (error instanceof PublicPictureError) return { ok: false, problem: pictureProblem[error.code] };
    return { ok: false, problem: "rejected" };
  }
  const finalMime = normalizeImageMime(file.type);
  if (!(newsletterImageMimes as readonly string[]).includes(finalMime)) return { ok: false, problem: "type" };
  if (file.size < 1 || file.size > newsletterImageMaxBytes) return { ok: false, problem: "size" };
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
