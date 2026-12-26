import { uploadInput } from "./files";
import { putFile } from "./put-file";

/** One picture from the device into the ministry's Files, kept private. Returns the new file's id, or null when any step refused it. */
export async function uploadWorkspaceImage(tenantId: string, file: File, onProgress: (percent: number) => void): Promise<string | null> {
  const base = `/api/workspaces/${tenantId}/files`;
  try {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const checksum = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const input = uploadInput.parse({ name: file.name, mime: file.type, size: file.size, checksum, visibility: "private" });
    const started = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    if (!started.ok) return null;
    const { file: made, upload } = await started.json();
    await putFile(file, upload, onProgress);
    const confirmed = await fetch(`${base}/${made.id}/confirm`, { method: "POST" });
    if (!confirmed.ok || (await confirmed.json()).status === "quarantined") return null;
    return made.id as string;
  } catch { return null; }
}
