import "server-only";
import { workerSettings } from "../worker-settings";
import { R2FileStorage } from "./r2";
import { S3Storage } from "./s3";
import { createSocialUploadDeleter, storageConfig } from "./s3-connection";
let storage: S3Storage | undefined;
export function getStorage() {
  return storage ??= new S3Storage(storageConfig());
}

// Used by the single-object routes. Node retains the same lazy S3 singleton.
export function getFileStorage(subject: string | null) {
  const scope = workerSettings.getStore();
  return scope ? new R2FileStorage(scope.bucket, scope.origin, scope.grantSecret, subject) : getStorage();
}

/**
 * The storage an image route (covers, community pictures, the link-in-bio photo, banner and gallery) passes to its service: R2 inside the
 * Worker, the S3 singleton on Node. `subject` is the signed-in user an R2 upload grant is bound to; reads and checks pass none.
 */
export const imageStorage = (subject: string | null = null) => () => getFileStorage(subject);

/** Removes an object nobody points to any more, and any unfinished parts of it. */
export async function removePrivateFile(key: string, multipartId: string | null = null) {
  const scope = workerSettings.getStore();
  if (scope) return void await scope.bucket.delete(key);
  const store = createSocialUploadDeleter();
  if (multipartId) await store.abortMultipart(key, multipartId);
  await store.deleteObject(key);
}

/** Streams a private object after the caller authorizes the exact key. */
export async function openPrivateFile(key: string) {
  const scope = workerSettings.getStore();
  return scope ? (await scope.bucket.get(key))?.body ?? null : getStorage().open(key);
}
