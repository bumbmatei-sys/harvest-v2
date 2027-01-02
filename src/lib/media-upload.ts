import { filenameMatchesMime, MAX_FILE_SIZE, normalizeFilename, sniffFileMime } from "@/lib/files";
import { pictureKind } from "@/lib/picture-kind";
import { PictureLimitError, publicPictureEdge, withoutHiddenData } from "@/lib/public-picture";
import { putFile, PutError, type PutGrant } from "@/lib/put-file";

/**
 * One way for a file to leave the device: look at its bytes, make it ready, ask for a slot, send it, have the server check it. The server's own limits,
 * byte checks and scan stay authoritative; this only avoids a doomed upload and says what happened.
 */

/**
 * `public-picture`: re-made on the device, so nothing a camera hides in it leaves with it; what cannot be re-made is refused, never sent as it is.
 * `keep-original`: stored byte for byte (Files, sold downloads, lesson and service files); only a missing or wrong type and name ending are put right.
 */
export type MediaTransform = "public-picture" | "keep-original";
export type MediaKind = "image" | "pdf" | "text";
export type MediaPolicy = { transform: MediaTransform; kinds: readonly MediaKind[]; /** The file as chosen. */ sourceMaxBytes: number; /** What is sent. */ outputMaxBytes: number; /** Longest side of a picture that is re-made. */ edge?: number };

/**
 * Provisional, until measured on a real phone. An open picture takes about four bytes a pixel whatever its file weighs, and a browser that runs out closes
 * the page with everything unsaved on it: 64 million is about 256 MB. A usual phone photo has 12 to 50 million pixels, a high-resolution one 108.
 * The pixel limit holds only for files over the stored limit, which used to be refused anyway: a picture of that size or less was always taken, whatever its
 * pixels, and still is.
 */
export const pictureSourceMaxBytes = 40 * 1024 * 1024;
export const pictureSourceMaxPixels = 64_000_000;
export const pixelLimit = (fileBytes: number) => fileBytes > MAX_FILE_SIZE ? pictureSourceMaxPixels : Infinity;

export const publicPicturePolicy = { transform: "public-picture", kinds: ["image"], sourceMaxBytes: pictureSourceMaxBytes, outputMaxBytes: MAX_FILE_SIZE, edge: publicPictureEdge } as const satisfies MediaPolicy;
export const storedFilePolicy = { transform: "keep-original", kinds: ["image", "pdf", "text"], sourceMaxBytes: MAX_FILE_SIZE, outputMaxBytes: MAX_FILE_SIZE } as const satisfies MediaPolicy;

/** Why a chosen file cannot be sent, found on the device. Each has its own sentence: Uploads.problems for a picture, Uploads.files for a stored file. */
export const fileProblems = ["empty", "sourceTooLarge", "tooManyPixels", "outputTooLarge", "type", "heic", "unreadable", "moving"] as const;
export type FileProblem = typeof fileProblems[number];
export const uploadProblemKey = (problem: string | undefined) => fileProblems.find((one) => one === problem) ?? null;
/** `room`: more files than there was place for. `quota`: a plan or storage limit; the server's sentence says which. */
export type MediaProblem = FileProblem | "rejected" | "stale" | "quota" | "interrupted" | "failed" | "blocked" | "room";
export type MediaPhase = "preparing" | "uploading" | "verifying";
/** How the two requests beside the transfer are made, where a screen has its own way (an ended sign-in is waited out, say). Throws when not answered. */
export type MediaSend = (url: string, body?: unknown) => Promise<Response>;
export type MediaHooks = { onPhase?: (phase: MediaPhase) => void; onProgress?: (percent: number) => void; signal?: AbortSignal; send?: MediaSend };
export type MediaResult =
  | { ok: true; state: "ready" | "checking"; fileId: string }
  /** `retry: "confirm"` only when the bytes were sent: asking for the check again is enough. `resume`: sent perhaps; see uploadOne. */
  | { ok: false; problem: MediaProblem; message?: string; fileId?: string; resume?: string; retry: "upload" | "confirm" | "none" };

/**
 * Where a file goes. Built by our own code from the screen's place in the app, never from anything a person typed. `visibility` is always said: a kind of
 * file does not decide who may see it. `sendsVisibility` is for a route that takes it in the request; the other routes fix it themselves.
 */
export type MediaTarget = {
  visibility: "private" | "public"; sendsVisibility?: boolean;
  grantUrl: string; confirmUrl: (fileId: string) => string; /** What the route wants beside the file's own facts. */ fields?: Readonly<Record<string, string>>;
};

const webpSize = (bytes: Uint8Array) => {
  const word = String.fromCharCode(...bytes.subarray(12, 16)), at = (index: number) => bytes[index] ?? 0;
  if (word === "VP8X") return { width: 1 + (at(24) | at(25) << 8 | at(26) << 16), height: 1 + (at(27) | at(28) << 8 | at(29) << 16) };
  if (word === "VP8L") return { width: 1 + (at(21) | (at(22) & 0x3f) << 8), height: 1 + (at(22) >> 6 | at(23) << 2 | (at(24) & 0x0f) << 10) };
  return { width: (at(26) | at(27) << 8) & 0x3fff, height: (at(28) | at(29) << 8) & 0x3fff };
};
/** A WebP that moves (the animation flag of its extended header): re-making it would keep only the first still. */
const isMovingWebp = (head: Uint8Array) => String.fromCharCode(...head.subarray(12, 16)) === "VP8X" && ((head[20] ?? 0) & 0x02) !== 0;
/** An iPhone's or Samsung's HEIC/HEIF picture: not a type we can open everywhere, and worth its own sentence. */
export const isHeic = (head: Uint8Array) => { const word = (from: number) => String.fromCharCode(...head.subarray(from, from + 4)); return word(4) === "ftyp" && ["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(word(8)); };

/** What the bytes say the file is. Text has no mark of its own, so it is taken only where the browser or the name says so, and never by renaming. */
function typeOf(file: File, head: Uint8Array) {
  const found = sniffFileMime(head);
  if (found) return found;
  const said = file.type.split(";")[0].trim().toLowerCase();
  return (said === "text/plain" || said === "") && filenameMatchesMime(file.name, "text/plain") ? "text/plain" as const : null;
}

/** How many pixels a picture's header says it has; 0 where the front of the file does not say. */
async function headerPixels(file: Blob) {
  const front = new Uint8Array(await file.slice(0, 1024 * 1024).arrayBuffer().catch(() => new ArrayBuffer(0)));
  const size = sniffFileMime(front) === "image/webp" ? webpSize(front) : pictureKind(front);
  return size ? size.width * size.height : 0;
}
/** Whether a picture is so large that failing to open it most likely means the device ran out of memory. */
export const veryLargePicture = async (file: Blob) => await headerPixels(file) > pictureSourceMaxPixels;

export type CheckedFile = { ok: true; file: File } | { ok: false; problem: FileProblem };
/** Looks at a chosen file without changing its bytes: its size, what it really is, and how large a picture it is. The answer carries the right type and name. */
export async function checkFile(chosen: File, policy: MediaPolicy): Promise<CheckedFile> {
  if (chosen.size < 1) return { ok: false, problem: "empty" };
  if (chosen.size > policy.sourceMaxBytes) return { ok: false, problem: "sourceTooLarge" };
  let head: Uint8Array;
  // Reading fails when the file is gone or only in the cloud.
  try { head = new Uint8Array(await chosen.slice(0, 64).arrayBuffer()); } catch { return { ok: false, problem: "unreadable" }; }
  const mime = typeOf(chosen, head), kind: MediaKind | null = mime === null ? null : mime === "application/pdf" ? "pdf" : mime === "text/plain" ? "text" : "image";
  if (!mime || !kind || !policy.kinds.includes(kind)) return { ok: false, problem: isHeic(head) && policy.kinds.includes("image") ? "heic" : "type" };
  if (mime === "image/webp" && policy.transform === "public-picture" && isMovingWebp(head)) return { ok: false, problem: "moving" };
  // The size stands near the front. Where it does not, it is known only once the picture is open (public-picture.ts looks again).
  if (kind === "image" && policy.transform === "public-picture" && await headerPixels(chosen) > pixelLimit(chosen.size)) return { ok: false, problem: "tooManyPixels" };
  const name = normalizeFilename(chosen.name, mime);
  return { ok: true, file: chosen.type === mime && chosen.name === name ? chosen : new File([chosen], name, { type: mime, lastModified: chosen.lastModified }) };
}

/** The file as it is sent. */
export async function prepareMedia(chosen: File, policy: MediaPolicy, onPhase?: (phase: MediaPhase) => void): Promise<CheckedFile> {
  const checked = await checkFile(chosen, policy);
  if (!checked.ok) return checked;
  onPhase?.("preparing");
  let file = checked.file;
  if (policy.transform === "public-picture") {
    try { file = await withoutHiddenData(file, policy.edge, { maxBytes: policy.outputMaxBytes, maxPixels: pixelLimit(checked.file.size) }); }
    catch (error) {
      if (error instanceof PictureLimitError) return { ok: false, problem: error.limit === "PIXELS" ? "tooManyPixels" : "outputTooLarge" };
      // The browser does not say why a picture would not open or be drawn; for a very large one, a smaller copy is what helps.
      return { ok: false, problem: await veryLargePicture(checked.file) ? "tooManyPixels" : "unreadable" };
    }
    // Only a picture that was really made anew goes on.
    if (file === checked.file) return { ok: false, problem: "unreadable" };
  }
  if (file.size < 1 || file.size > policy.outputMaxBytes) return { ok: false, problem: "outputTooLarge" };
  return { ok: true, file };
}

export async function sha256Hex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type Summary = { id: string; status: "pending" | "uploaded" | "quarantined" | "ready" };
type Refusal = { error?: unknown; details?: { reason?: unknown } };
const json = async <T>(response: Response) => (await response.json().catch(() => null)) as T | null;
const post: MediaSend = (url, body) => fetch(url, { method: "POST", ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
/** An address on this site only; anything else is a fault in our code. */
function ours(url: string) {
  // A browser drops tabs and line breaks from an address, so "/<tab>/host" would be another site.
  if (!/^\/(?![/\\])[^\u0000-\u001f\u007f]*$/.test(url)) throw new Error("UPLOAD_ADDRESS_NOT_OURS");
  return url;
}

/** A refused slot. A reached limit is not a change made elsewhere or a missing right: the server's own sentence says what happened. */
async function refused(response: Response): Promise<MediaResult> {
  const body = await json<Refusal>(response), reason = body?.details?.reason, message = typeof body?.error === "string" && body.error.trim() ? body.error : undefined;
  const quota = response.status === 429 || (response.status === 409 && reason === "storage_full") || (response.status === 403 && (reason === "plan_limit" || reason === "plan_feature"));
  if (quota) return { ok: false, problem: "quota", ...(message ? { message } : {}), retry: "none" };
  if (response.status === 400) return { ok: false, problem: "rejected", retry: "none" };
  if (response.status === 409) return { ok: false, problem: "stale", retry: "none" };
  return { ok: false, problem: "failed", retry: "upload" };
}

/** Asks the server to check (and scan) what was sent. Safe to repeat: a file still being checked stays "checking". */
export async function confirmMedia(target: MediaTarget, fileId: string, send: MediaSend = post): Promise<MediaResult> {
  const url = ours(target.confirmUrl(fileId));
  let response: Response;
  try { response = await send(url); } catch { return { ok: false, problem: "interrupted", fileId, retry: "confirm" }; }
  // The server is in trouble or asks to wait: that says nothing about the file.
  if (response.status >= 500 || response.status === 429) return { ok: false, problem: "interrupted", fileId, retry: "confirm" };
  const file = response.ok ? await json<Summary>(response) : null;
  if (!file) return { ok: false, problem: "failed", fileId, retry: "confirm" };
  if (file.status === "quarantined") return { ok: false, problem: "blocked", fileId, retry: "none" };
  return { ok: true, state: file.status === "ready" ? "ready" : "checking", fileId };
}

/**
 * The whole upload of one file. When the answer to the transfer is lost the file may be there all the same, so it is asked for once before anything is sent
 * again; if that question is lost too, the result carries `resume`, and handing it back asks first the next time. No slot is spent on a file already sent.
 */
export async function uploadOne(target: MediaTarget, chosen: File, policy: MediaPolicy, { onPhase, onProgress, signal, resume, send = post }: MediaHooks & { resume?: string } = {}): Promise<MediaResult> {
  const grantUrl = ours(target.grantUrl);
  if (resume) {
    onPhase?.("verifying");
    const there = await confirmMedia(target, resume, send);
    if (there.ok || there.problem === "blocked") return there;
    if (there.problem === "interrupted") return { ok: false, problem: "interrupted", resume, retry: "upload" };
  }
  const prepared = await prepareMedia(chosen, policy, onPhase);
  if (!prepared.ok) return { ...prepared, retry: "none" };
  const { file } = prepared;
  let bytes: ArrayBuffer, checksum: string, created: Response;
  try { bytes = await file.arrayBuffer(); checksum = await sha256Hex(bytes); } catch { return { ok: false, problem: "unreadable", retry: "none" }; }
  const request = { ...target.fields, name: file.name, mime: file.type, size: file.size, checksum, ...(target.sendsVisibility ? { visibility: target.visibility } : {}) };
  if (signal?.aborted) return { ok: false, problem: "interrupted", retry: "upload" };
  try { created = await send(grantUrl, request); } catch { return { ok: false, problem: "interrupted", retry: "upload" }; }
  if (!created.ok) return refused(created);
  const grant = await json<{ file: Summary; upload: PutGrant }>(created);
  if (!grant) return { ok: false, problem: "failed", retry: "upload" };
  onPhase?.("uploading"); onProgress?.(0);
  try { await putFile(new Blob([bytes], { type: file.type }), grant.upload, (percent) => onProgress?.(percent), signal); }
  catch (error) {
    const code = error instanceof PutError ? error.code : "CONNECTION";
    if (code === "FAILED") return { ok: false, problem: "failed", retry: "upload" };
    if (code === "ABORTED" || signal?.aborted) return { ok: false, problem: "interrupted", retry: "upload" };
    onPhase?.("verifying");
    const there = await confirmMedia(target, grant.file.id, send);
    if (there.ok || there.problem === "blocked") return there;
    // Answered, but nothing there: the next try starts anew. Not answered: the next try asks again first.
    return { ok: false, problem: "interrupted", retry: "upload", ...(there.problem === "interrupted" ? { resume: grant.file.id } : {}) };
  }
  onProgress?.(100); onPhase?.("verifying");
  return confirmMedia(target, grant.file.id, send);
}

/**
 * Several files, two at a time, with one result each in the order they were chosen; one that fails does not lose the others. At most `room` are sent. After a
 * reached limit no further file is started. `onDone` tells of each as it ends (not in order), so a screen adds to its own current list.
 */
export async function uploadMany(target: MediaTarget, files: readonly File[], policy: MediaPolicy, { room, onDone, signal }: { room: number; onDone?: (index: number, result: MediaResult) => void; signal?: AbortSignal }): Promise<MediaResult[]> {
  const results: MediaResult[] = [];
  let next = 0, limit: MediaResult | null = null;
  const end = (index: number, result: MediaResult) => { results[index] = result; onDone?.(index, result); };
  async function work() {
    while (next < files.length) {
      const index = next++;
      if (index >= room) end(index, { ok: false, problem: "room", retry: "none" });
      else if (limit) end(index, limit);
      else if (signal?.aborted) end(index, { ok: false, problem: "interrupted", retry: "upload" });
      else {
        const result = await uploadOne(target, files[index], policy, { signal }).catch((): MediaResult => ({ ok: false, problem: "failed", retry: "upload" }));
        if (!result.ok && result.problem === "quota") limit = result;
        end(index, result);
      }
    }
  }
  await Promise.all([work(), work()]);
  return results;
}
