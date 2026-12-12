/**
 * In-app only files (Harvest Mobile FA-9, founder decision 12 Dec 2026): every course and product file opens inside Harvest, with no download button,
 * and "Save offline" keeps the copy in the app's own storage on that device (src/lib/offline-files.ts), never as a file in the phone's Files or
 * Downloads. This stops an average person from downloading and sharing a file; a technical person could still extract one (accepted limit: no DRM,
 * no watermarking). Owners and editors keep their management downloads in the ministry editor.
 */

/** Which in-app viewer draws the file. `other` is a card saying the file opens in Harvest only (no download, no hand-over to another app). */
export type ViewerKind = "pdf" | "image" | "audio" | "video" | "text" | "other";

const imageMimes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const textMimes = new Set(["text/plain", "text/markdown", "text/csv"]);
const byName: [RegExp, ViewerKind][] = [
  [/\.pdf$/i, "pdf"],
  [/\.(?:png|jpe?g|webp|gif|avif)$/i, "image"],
  [/\.(?:mp3|m4a|wav|ogg|oga|aac|flac)$/i, "audio"],
  [/\.(?:mp4|m4v|mov|webm|ogv)$/i, "video"],
  [/\.(?:txt|md|markdown|csv)$/i, "text"],
];

/** The viewer for a file, by its type, or by its name when the type is not known (a product file carries only its name). */
export function viewerKind(file: { mime: string | null; name: string }): ViewerKind {
  const mime = file.mime?.toLowerCase().split(";")[0].trim() ?? "";
  if (mime && mime !== "application/octet-stream") {
    if (mime === "application/pdf") return "pdf";
    if (imageMimes.has(mime)) return "image";
    if (mime.startsWith("audio/")) return "audio";
    if (mime.startsWith("video/")) return "video";
    if (textMimes.has(mime)) return "text";
    return "other";
  }
  return byName.find(([pattern]) => pattern.test(file.name))?.[1] ?? "other";
}

/** The type the viewer gives the bytes it draws (the attachment route sends them as a plain byte stream). */
export function viewerMime(file: { mime: string | null; name: string }) {
  if (file.mime && file.mime !== "application/octet-stream") return file.mime;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? "";
  const known: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    gif: "image/gif", avif: "image/avif", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", aac: "audio/aac",
    flac: "audio/flac", mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", ogv: "video/ogg", txt: "text/plain",
    md: "text/markdown", markdown: "text/markdown", csv: "text/csv" };
  return known[ext] ?? "application/octet-stream";
}

/**
 * Where a file's bytes come from: `harvest` is Harvest's own authorised address (the lesson attachment route), so the file opens in the in-app viewer
 * and can be saved offline; `external` is a product (download) file, whose address today points at external storage, so it keeps its current
 * behaviour (the browser opens that address). This is the single seam: when the same-origin route for product files lands, return `harvest` for
 * products too and every screen (Library resource, Downloads, the product page, Store access) switches to the in-app viewer and offline copies.
 */
export type FileSource = "harvest" | "external";
export function resolveFileSource(file: { source: "lesson" | "product" }): FileSource {
  return file.source === "lesson" ? "harvest" : "external";
}

/** Text shown at most (characters): a longer text file is cut here. */
export const textViewLimit = 200_000;
