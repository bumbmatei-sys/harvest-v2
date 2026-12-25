/**
 * Library > Resources and Downloads (Harvest Mobile FA-7): the shape of one file the signed-in person can open, shared by the server read
 * (src/server/my-resources.ts) and the phone screens. A course resource is a file on a published lesson of a course they are enrolled in; a product
 * file is a file of a download they own. Both sources provide the stored media type and byte length.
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
  /** What the file is called on screen: the product's title when it is the only file, else the file's name without its ending. */
  title: string;
  /** The ministry's published name, and whether the item has a cover picture of its own. */
  ministry: string | null;
  hasCover: boolean;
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

/** A file's name without its ending ("Psalms.pdf" reads "Psalms"). */
export const plainName = (name: string) => name.replace(/\.[a-z0-9]{1,8}$/i, "") || name;
export const isPdf = (resource: Pick<MyResource, "mime" | "name">) => resource.mime === "application/pdf" || /\.pdf$/i.test(resource.name);
/** Harvest's own address for a product file: access is checked there on every request. A course file has a signed address read from its list. */
export const productFileAddress = (slug: string, fileId: string) => `/api/catalog/${encodeURIComponent(slug)}/files/${encodeURIComponent(fileId)}/inline`;
