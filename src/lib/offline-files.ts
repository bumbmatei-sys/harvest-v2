"use client";
import { productFileAddress, type MyResource } from "@/lib/my-resources";

/**
 * Offline copies of Library resources (Harvest Mobile FA-7 Downloads), kept in the browser's Cache Storage beside the PWA's own cache
 * (public/sw.js keeps only `harvest-offline-*` caches and never touches these). One cache per signed-in person; sign-out deletes every one
 * (src/lib/sign-out.ts). Each copy is stored under a made-up address that is never requested from the network, with what the list needs
 * (name, item, size, saved time) in a header. Removing a copy only deletes it from this device: the resource stays in the Library.
 */
export type OfflineFile = Pick<MyResource, "key" | "source" | "slug" | "itemTitle" | "lessonId" | "lessonTitle" | "fileId" | "name" | "mime" | "title" | "ministry"> & { size: number; savedAt: string;
  /** A small picture for the list: the item's cover, else the PDF's first page; and the PDF's page count. */
  cover?: string; pages?: number };
/** Whose copies the device holds, for the offline screen, which has no session to ask. Cleared at sign-out. */
export const offlineOwnerKey = "harvest-offline-owner";
export const offlineChanged = "harvest-offline-changed";
const changed = () => { if (typeof window !== "undefined") window.dispatchEvent?.(new Event(offlineChanged)); };
export function rememberOwner(user: string) { try { window.localStorage.setItem(offlineOwnerKey, user); } catch { /* blocked storage */ } }

const prefix = "harvest-downloads-";
const metaHeader = "x-harvest-offline-file";
const cacheName = (user: string) => `${prefix}${user}`;
const address = (key: string) => `/offline-files/${encodeURIComponent(key)}`;

/** False where Cache Storage is missing (an old browser, a non-secure address): the screens then offer Open (the in-app viewer) only. */
export function offlineSupported() {
  return typeof window !== "undefined" && "caches" in window;
}

async function open(user: string) { return caches.open(cacheName(user)); }
// For looking and removing: opening a store makes it, so a person with nothing saved is never opened. Only saving a file makes one.
async function existing(user: string) { return await caches.has(cacheName(user)) ? open(user) : null; }

export async function listOfflineFiles(user: string): Promise<OfflineFile[]> {
  if (!offlineSupported()) return [];
  const cache = await existing(user);
  if (!cache) return [];
  const files: OfflineFile[] = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    const raw = response?.headers.get(metaHeader);
    if (!raw) continue;
    try { files.push(JSON.parse(decodeURIComponent(raw)) as OfflineFile); } catch { await cache.delete(request); }
  }
  return files.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function saveOfflineFile(user: string, resource: MyResource, body: Blob, extra: Pick<OfflineFile, "cover" | "pages"> = {}): Promise<OfflineFile> {
  const file: OfflineFile = { key: resource.key, source: resource.source, slug: resource.slug, itemTitle: resource.itemTitle, lessonId: resource.lessonId,
    lessonTitle: resource.lessonTitle, fileId: resource.fileId, name: resource.name, mime: resource.mime, title: resource.title, ministry: resource.ministry,
    size: body.size, savedAt: new Date().toISOString(), ...extra };
  const headers = { "Content-Type": resource.mime ?? "application/octet-stream", "Content-Length": String(body.size), [metaHeader]: encodeURIComponent(JSON.stringify(file)) };
  await (await open(user)).put(address(resource.key), new Response(body, { headers }));
  rememberOwner(user);
  changed();
  return file;
}

export async function readOfflineFile(user: string, key: string): Promise<Blob | null> {
  if (!offlineSupported()) return null;
  const response = await (await existing(user))?.match(address(key));
  return response ? response.blob() : null;
}

export async function removeOfflineFile(user: string, key: string) {
  if (!offlineSupported()) return;
  await (await existing(user))?.delete(address(key));
  changed();
}

/**
 * Whether the server now refuses this one file. The Library list stops at the newest courses and purchases, so a file missing from it is asked
 * about on its own; anything but a clear "no" keeps the copy.
 */
async function accessEnded(file: OfflineFile) {
  const item = `/api/catalog/${encodeURIComponent(file.slug)}`, init = { cache: "no-store", credentials: "same-origin" } as const;
  try {
    const response = file.source === "lesson" ? await fetch(`${item}/resources`, init) : await fetch(productFileAddress(file.slug, file.fileId), { ...init, method: "HEAD" });
    if (response.status === 403 || response.status === 404) return true;
    if (!response.ok || file.source !== "lesson") return false;
    const { items } = await response.json() as { items: { lessonId: string; fileId: string }[] };
    return !items.some((row) => row.lessonId === file.lessonId && row.fileId === file.fileId);
  } catch { return false; }
}

/** Removes this person's copies of one course's lesson files (they left the course). Never throws: the Library prunes what is left. */
export async function removeCourseOfflineFiles(user: string, slug: string) {
  try {
    for (const file of await listOfflineFiles(user)) if (file.source === "lesson" && file.slug === slug) await removeOfflineFile(user, file.key);
  } catch { /* nothing stored */ }
}

/** Deletes the copies of resources the person can no longer open (access ended, item unpublished). `available` is the current Library. */
export async function pruneOfflineFiles(user: string, available: ReadonlySet<string>) {
  const kept: OfflineFile[] = [];
  for (const file of await listOfflineFiles(user)) {
    if (available.has(file.key) || !await accessEnded(file)) kept.push(file); else await removeOfflineFile(user, file.key);
  }
  return kept;
}

/**
 * Deletes every other person's copies on this device, keeping only `user`'s. A session can end without sign-out (it expires, Sign out everywhere
 * from another device, cleared cookies), so the Library screens call this whenever they open for a signed-in person. Never throws.
 */
export async function forgetOtherPeople(user: string) {
  try {
    if (typeof caches === "undefined") return;
    const keep = cacheName(user);
    for (const name of await caches.keys()) if (name.startsWith(prefix) && name !== keep) await caches.delete(name);
  } catch { /* nothing stored */ }
}

/**
 * Shared-device cleanup right after a successful sign-in: `data` is the auth client's sign-in answer, and the signed-in person's id in it decides
 * whose copies stay, so other people's copies go even if this person never opens the Library. Without an id it does nothing. Never throws.
 */
export async function forgetOthersAfterSignIn(data: unknown) {
  try {
    const user = (data as { user?: { id?: unknown } } | null | undefined)?.user?.id;
    if (typeof user === "string" && user) await forgetOtherPeople(user);
  } catch { /* nothing to clean */ }
}

/** Every person's offline copies on this device (sign-out). Never throws: a device without Cache Storage has nothing to delete. */
export async function deleteOfflineFiles() {
  try { window.localStorage.removeItem(offlineOwnerKey); } catch { /* no window or blocked storage */ }
  try {
    if (typeof caches === "undefined") return;
    for (const name of await caches.keys()) if (name.startsWith(prefix)) await caches.delete(name);
  } catch { /* nothing stored */ }
}
