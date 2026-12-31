import type { RequestResult } from "@/hooks/use-request";
import { confirmMedia, publicPicturePolicy, storedFilePolicy, uploadOne, type MediaPhase, type MediaPolicy, type MediaProblem, type MediaResult, type MediaSend, type MediaTarget } from "@/lib/media-upload";

/** `scanning`: the file is stored and its check has not answered yet; it cannot be used before it does. */
export type StoredUploadProblem = MediaProblem | "scanning";
export type StoredUploadOutcome =
  | { ok: true; id: string; status: "ready" }
  /** `error` is the server's own sentence, said instead of the problem's. `again` repeats only the part that is needed, without the file being chosen again. */
  | { ok: false; problem: StoredUploadProblem; error?: string; again?: () => Promise<StoredUploadOutcome>; /** The bytes arrived: `again` only asks for the check. */ fileSent?: true };
export type UploadStage = "" | MediaPhase;
/** The screen's own request (useRequest), so a save that meets an ended sign-in waits and is sent again. */
export type Requester = (path: string, init: { method: string; body?: unknown }) => Promise<RequestResult<unknown>>;
type Options = {
  /** A picture meant to be shown publicly: it is re-made on the device first. Other files are stored as they are. */
  publicPicture?: boolean; /** Longest side of a public picture, when smaller than the usual limit. */ edge?: number;
  onStage?: (stage: UploadStage) => void; onProgress?: (percent: number) => void;
  /** Who may see the file. Only the Files screen lets a person choose "public"; everywhere else a file is private. */ visibility?: "private" | "public";
};

/** Uploads one file to the ministry's private files through the shared upload (media-upload.ts) and the file service's own slot and check. */
export function uploadCatalogFile(request: Requester, tenantId: string, chosen: File, { publicPicture = false, edge, onStage, onProgress, visibility = "private" }: Options = {}): Promise<StoredUploadOutcome> {
  const base = `/api/workspaces/${tenantId}/files`;
  const target: MediaTarget = { visibility, sendsVisibility: true, grantUrl: base, confirmUrl: (id) => `${base}/${id}/confirm` };
  const policy: MediaPolicy = publicPicture ? { ...publicPicturePolicy, ...(edge ? { edge } : {}) } : storedFilePolicy;
  let said: string | undefined;
  const send: MediaSend = async (url, body) => {
    const result = await request(url, { method: "POST", ...(body === undefined ? {} : { body }) });
    said = result.ok || !result.status ? undefined : result.error;
    if (result.ok) return Response.json(result.data);
    if (!result.status) throw new Error("NOT_ANSWERED");
    return Response.json({ error: result.error, details: result.details }, { status: result.status });
  };
  const run = async (work: () => Promise<MediaResult>): Promise<StoredUploadOutcome> => {
    said = undefined;
    let result: MediaResult;
    try { result = await work(); }
    catch { result = { ok: false, problem: "failed", retry: "upload" }; }
    finally { onStage?.(""); }
    if (result.ok && result.state === "ready") return { ok: true, id: result.fileId, status: "ready" };
    const check = (id: string) => () => { onStage?.("verifying"); return run(() => confirmMedia(target, id, send)); };
    if (result.ok) return { ok: false, problem: "scanning", again: check(result.fileId) };
    const { problem, retry, fileId, resume } = result;
    const again = retry === "confirm" && fileId ? check(fileId) : retry === "upload" ? () => run(() => upload(resume)) : undefined;
    // A lost connection is said as that: a sentence about a half-finished upload would not help.
    return { ok: false, problem, ...(said && problem !== "interrupted" ? { error: said } : {}), ...(again ? { again } : {}), ...(retry === "confirm" ? { fileSent: true as const } : {}) };
  };
  const upload = (resume?: string) => uploadOne(target, chosen, policy, { onPhase: onStage, onProgress, send, resume });
  return run(() => { onProgress?.(0); return upload(); });
}

/** A chosen list of files with one upload added: in place of `replacing` where that is still there, else at the end. Applied to the list as it is now, not as it was when the upload started. */
export function withFile(list: readonly string[], id: string, limit: number, replacing: string | null = null): string[] {
  if (list.includes(id)) return [...list];
  if (replacing && list.includes(replacing)) return list.map((one) => (one === replacing ? id : one));
  return list.length < limit ? [...list, id] : [...list];
}
