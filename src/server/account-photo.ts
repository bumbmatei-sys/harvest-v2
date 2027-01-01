import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { users } from "../db/schema";
import { lockAccount } from "./account-lock";
import { parsePlainJpeg } from "../lib/plain-jpeg";
import { parseProfileWebp, photoMaxBytes, photoMaxEdge } from "../lib/webp";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

/**
 * The person's own photo. The browser resizes it to 256 px, as WebP or, where it cannot write that, JPEG; the server stores it only after a strict
 * structural parse of the bytes (src/lib/webp.ts, src/lib/plain-jpeg.ts: one picture, no metadata, bounded size, no trailing bytes), so no image library
 * runs on the server. It lives on the profile row (0261): deleted with the
 * account, never selectable by the app role, served by `user_photo_read`.
 */
export { photoMaxBytes as photoUploadLimit } from "../lib/webp";
const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));
export const photoAddress = (userId: string, hash: string) => `/api/account/photo/${encodeURIComponent(userId)}?v=${hash.slice(0, 12)}`;

/** What the bytes are, whatever the sender says. */
const photoType = (input: Uint8Array) => parseProfileWebp(input) ? "image/webp" : parsePlainJpeg(input, { edge: photoMaxEdge, bytes: photoMaxBytes }) ? "image/jpeg" : null;

export async function setAccountPhoto(db: Database, userId: string, input: Uint8Array) {
  const mime = photoType(input);
  if (!mime) throw invalid();
  const bytes = Buffer.from(input);
  const hash = createHash("sha256").update(bytes).digest("hex");
  await withUser(db, userId, async (tx) => {
    await lockAccount(tx, userId);
    // Two statements, not an upsert: ON CONFLICT DO UPDATE would need to read the bytes back, which the app role may not.
    const updated = await tx.execute(sql`update user_profiles set photo = ${bytes}, photo_mime = ${mime}, photo_hash = ${hash}, updated_at = now() where user_id = ${userId}`);
    if (!updated.rowCount) await tx.execute(sql`insert into user_profiles (user_id, photo, photo_mime, photo_hash) values (${userId}, ${bytes}, ${mime}, ${hash}) on conflict (user_id) do nothing`);
    await tx.update(users).set({ image: photoAddress(userId, hash), updatedAt: new Date() }).where(eq(users.id, userId));
  });
  return { image: photoAddress(userId, hash) };
}

export async function removeAccountPhoto(db: Database, userId: string) {
  await withUser(db, userId, async (tx) => {
    await lockAccount(tx, userId);
    await tx.execute(sql`update user_profiles set photo = null, photo_mime = null, photo_hash = null, updated_at = now() where user_id = ${userId}`);
    await tx.update(users).set({ image: null, updatedAt: new Date() }).where(eq(users.id, userId));
  });
  return { image: null };
}

/** The photo of `owner` for the signed-in person, or a 404 when there is none or the two share no ministry or community. */
export async function readAccountPhoto(db: Database, viewer: string, owner: string) {
  const row = await withUser(db, viewer, async (tx) =>
    (await tx.execute<{ mime: string; bytes: Buffer }>(sql`select mime, bytes from public.user_photo_read(${owner})`)).rows[0]);
  if (!row) throw new AccessError(404, message("Errors.fileNotFound"));
  return row;
}
