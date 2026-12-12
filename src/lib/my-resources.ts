import { resolveFileSource } from "./in-app-files";

/**
 * Library > Resources and Downloads (Harvest Mobile FA-7): the shape of one file the signed-in person can open, shared by the server read
 * (src/server/my-resources.ts) and the phone screens. A course resource is a file on a published lesson of a course they are enrolled in; a product
 * file is a file of a download they own. Product files carry no type or size (the catalogue's content read gives only their name).
 */
export type MyResource = {
  /** Stable within the person's library: `lesson:<slug>:<lesson>:<file>` or `product:<slug>:<file>`. */
  key: string;
  source: "lesson" | "product";
  slug: string;
  /** The course or product title. */
  itemTitle: string;
  lessonId: string | null;
  lessonTitle: string | null;
  fileId: string;
  name: string;
  mime: string | null;
  size: number | null;
};
export type ResourceKind = "document" | "media";

export function resourceKey(source: MyResource["source"], slug: string, fileId: string, lessonId?: string | null) {
  return source === "lesson" ? `lesson:${slug}:${lessonId}:${fileId}` : `product:${slug}:${fileId}`;
}

const mediaNames = /\.(?:png|jpe?g|gif|webp|heic|avif|mp3|m4a|wav|ogg|aac|flac|mp4|m4v|mov|webm)$/i;
/** Images, audio and video are Media; everything else (PDFs, text, slides, sheets) is a Document. A product file is judged by its name. */
export function resourceKind(resource: Pick<MyResource, "mime" | "name">): ResourceKind {
  if (resource.mime) return /^(?:image|audio|video)\//.test(resource.mime) ? "media" : "document";
  return mediaNames.test(resource.name) ? "media" : "document";
}

/** The full-screen detail of one resource. */
export function resourceHref(resource: Pick<MyResource, "source" | "slug" | "fileId" | "lessonId">) {
  const path = `/account/resources/${encodeURIComponent(resource.slug)}/${encodeURIComponent(resource.fileId)}`;
  return resource.source === "lesson" && resource.lessonId ? `${path}?lesson=${encodeURIComponent(resource.lessonId)}` : path;
}

/** Where the resource comes from: the lesson in its course, or the product page. */
export function resourceSourceHref(resource: Pick<MyResource, "source" | "slug" | "lessonId">) {
  const slug = encodeURIComponent(resource.slug);
  return resource.source === "lesson" ? `/courses/${slug}/learn${resource.lessonId ? `?lesson=${encodeURIComponent(resource.lessonId)}` : ""}` : `/products/${slug}`;
}

/** Shown inside the page (the file is fetched and drawn here): plain raster images and plain text, at most 2 MB. Anything else shows in the in-app viewer (Open). */
export const previewLimit = 2 * 1024 * 1024;
const previewMimes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "text/plain", "text/markdown", "text/csv"]);
export function previewable(resource: Pick<MyResource, "mime" | "size" | "source">) {
  return resource.source === "lesson" && resource.mime !== null && previewMimes.has(resource.mime) && resource.size !== null && resource.size <= previewLimit;
}
/** Saved on the device and opened in the in-app viewer: files whose bytes come from Harvest's own address (the single seam, src/lib/in-app-files.ts). */
export const offlineCapable = (resource: Pick<MyResource, "source">) => resolveFileSource(resource) === "harvest";
