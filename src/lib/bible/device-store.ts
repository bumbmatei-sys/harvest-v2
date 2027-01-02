/**
 * Where the Bible keeps personal data on this device (until the server keeps it): one localStorage key per person, so a shared device never shows one
 * person's bookmarks, highlights or reflections to the next. Opening the Bible deletes every other person's key, sign-in deletes other people's keys,
 * and sign-out deletes them all (src/lib/sign-out.ts). The "fixture" in the key name is kept so saved items are not lost.
 */
export type DeviceStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
export const BIBLE_DEVICE_PREFIX = "harvest-bible-fixture";
/** The key for one signed-in person, or for a visitor (reading settings only: a visitor cannot save verses). */
export const bibleDeviceKey = (owner: string | null) => owner ? `${BIBLE_DEVICE_PREFIX}-v1:user:${owner}` : `${BIBLE_DEVICE_PREFIX}-v1:visitor`;

export function deviceStorage(): DeviceStorage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}
function keys(storage: DeviceStorage) {
  const found: string[] = [];
  for (let index = 0; index < storage.length; index++) { const key = storage.key(index); if (key?.startsWith(BIBLE_DEVICE_PREFIX)) found.push(key); }
  return found;
}
/** Deletes every Bible key on this device except `owner`'s own (their key, and any kept beside it under `key:`). Never throws. */
export function forgetOtherBibleData(owner: string | null, storage: DeviceStorage | null = deviceStorage()) {
  const own = bibleDeviceKey(owner);
  try { if (storage) for (const key of keys(storage)) if (key !== own && !key.startsWith(`${own}:`)) storage.removeItem(key); } catch { /* nothing stored */ }
}
/** Deletes every person's Bible data on this device (sign-out). Never throws. */
export function deleteBibleDeviceData(storage: DeviceStorage | null = deviceStorage()) {
  try { if (storage) for (const key of keys(storage)) storage.removeItem(key); } catch { /* nothing stored */ }
}
/** After a successful sign-in: `data` is the auth client's answer; other people's Bible data goes. Never throws. */
export function forgetBibleDataAfterSignIn(data: unknown, storage: DeviceStorage | null = deviceStorage()) {
  const user = (data as { user?: { id?: unknown } } | null | undefined)?.user?.id;
  if (typeof user === "string" && user) forgetOtherBibleData(user, storage);
}
