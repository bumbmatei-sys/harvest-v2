import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import type { Database } from "../db/client";
import { users } from "../db/schema";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

/**
 * The person's own photo. The upload is decoded and re-encoded as a 256-pixel square WebP (EXIF and every other chunk dropped), so what is stored is
 * never the uploaded file. It lives on the profile row (0261): deleted with the account, never selectable by the app role, served by `user_photo_read`.
 */
export const photoUploadLimit = 5 * 1024 * 1024;
const edge = 256, maxInputPixels = 40_000_000;
const invalid = () => new AccessError(400, message("Errors.checkTheSuppliedDetails"));
export const photoAddress = (userId: string, hash: string) => `/api/account/photo/${encodeURIComponent(userId)}?v=${hash.slice(0, 12)}`;

export async function setAccountPhoto(db: Database, userId: string, input: Buffer) {
  if (input.length === 0 || input.length > photoUploadLimit) throw invalid();
  let bytes: Buffer;
  try {
    const image = sharp(input, { limitInputPixels: maxInputPixels, failOn: "error" });
    const { format } = await image.metadata();
    if (format !== "jpeg" && format !== "png" && format !== "webp") throw invalid();
    bytes = await image.rotate().resize(edge, edge, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  } catch (error) {
    if (error instanceof AccessError) throw error;
    throw invalid();
  }
  const hash = createHash("sha256").update(bytes).digest("hex");
  await withUser(db, userId, async (tx) => {
    // Two statements, not an upsert: ON CONFLICT DO UPDATE would need to read the bytes back, which the app role may not.
    const updated = await tx.execute(sql`update user_profiles set photo = ${bytes}, photo_mime = 'image/webp', photo_hash = ${hash}, updated_at = now() where user_id = ${userId}`);
    if (!updated.rowCount) await tx.execute(sql`insert into user_profiles (user_id, photo, photo_mime, photo_hash) values (${userId}, ${bytes}, 'image/webp', ${hash}) on conflict (user_id) do nothing`);
    await tx.update(users).set({ image: photoAddress(userId, hash), updatedAt: new Date() }).where(eq(users.id, userId));
  });
  return { image: photoAddress(userId, hash) };
}

export async function removeAccountPhoto(db: Database, userId: string) {
  await withUser(db, userId, async (tx) => {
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
