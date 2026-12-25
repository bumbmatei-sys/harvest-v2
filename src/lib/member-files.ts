"use client";
/** A course or product file of the signed-in person: its bytes (access is checked on every request) and its copy kept inside Harvest. */
import { publicCoverSrc } from "./catalog";
import { isPdf, productFileAddress, resourceKey, type MyResource } from "./my-resources";
import { saveOfflineFile, type OfflineFile } from "./offline-files";
import { firstPage } from "./pdf-client";

export type FileRef = Pick<MyResource, "source" | "slug" | "fileId" | "lessonId">;
export const refKey = (file: FileRef) => resourceKey(file.source, file.slug, file.fileId, file.lessonId);

async function json<T>(address: string): Promise<T | null> {
  const response = await fetch(address, { cache: "no-store", credentials: "same-origin" }).catch(() => null);
  return response?.ok ? response.json() as Promise<T> : null;
}
export const myResources = () => json<MyResource[]>("/api/account/resources");

/** The file's bytes, or null when refused or offline. A course file's address is signed for a minute, so it is read fresh. */
export async function fileBytes(file: FileRef): Promise<Blob | null> {
  let address: string | undefined = productFileAddress(file.slug, file.fileId);
  if (file.source === "lesson") {
    const list = await json<{ items: { lessonId: string; fileId: string; downloadHref: string }[] }>(`/api/catalog/${encodeURIComponent(file.slug)}/resources`);
    address = list?.items.find((item) => item.lessonId === file.lessonId && item.fileId === file.fileId)?.downloadHref;
  }
  const response = address ? await fetch(address, { cache: "no-store", credentials: "same-origin" }).catch(() => null) : null;
  return response?.ok ? response.blob() : null;
}

const dataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); });
/** The list picture: the item's own cover, else the first page of the PDF; kept with the copy, so it shows without internet. */
export async function filePicture(resource: Pick<MyResource, "slug" | "hasCover" | "mime" | "name">, body: Blob | null): Promise<Pick<OfflineFile, "cover" | "pages">> {
  const first = body && isPdf(resource) ? await firstPage(body).catch(() => null) : null;
  let cover = first?.cover;
  if (resource.hasCover) {
    const response = await fetch(publicCoverSrc(resource.slug), { credentials: "same-origin" }).catch(() => null);
    if (response?.ok) cover = await dataUrl(await response.blob()).catch(() => cover);
  }
  return { ...(cover ? { cover } : {}), ...(first ? { pages: first.pages } : {}) };
}

/** Saves one of the person's own files inside Harvest; null when it is not (or no longer) theirs, or cannot be read. */
export async function keepFile(user: string, file: FileRef): Promise<OfflineFile | null> {
  const resource = (await myResources())?.find((item) => item.key === refKey(file));
  const body = resource ? await fileBytes(resource) : null;
  if (!resource || !body) return null;
  return saveOfflineFile(user, resource, body, await filePicture(resource, body));
}
