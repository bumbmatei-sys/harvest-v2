import { afterAll, beforeAll, expect, it } from "vitest";
import sharp from "sharp";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { readAccountPhoto, removeAccountPhoto, setAccountPhoto } from "../../src/server/account-photo";
import { withUser } from "../../src/server/tenancy";
import { stripJpegMetadata } from "../../src/lib/plain-jpeg";
import { AccessError } from "../../src/server/permissions";

// The personal photo (0261): re-encoded on upload, never selectable by the app role, served only to the person and to people who share a ministry.
let f: Awaited<ReturnType<typeof testDatabase>>;
const ids = ["ph-owner", "ph-mate", "ph-stranger"];
const status = async (p: Promise<unknown>) => { const e = await p.then(() => null, (x) => x); expect(e).toBeInstanceOf(AccessError); return (e as AccessError).status; };
const photo = () => sharp({ create: { width: 256, height: 256, channels: 3, background: "#336699" } }).webp({ quality: 70 }).toBuffer();

beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(ids.map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  const tenant = (await createWorkspace(f.db, "ph-owner", "Grace Fellowship", "church")).tenantId;
  await putMember(f.db, "ph-owner", tenant, "ph-mate@example.invalid", "member");
}, 120000);
afterAll(async () => { await f?.close(); });

it("stores the WebP as sent, points users.image at it, and serves it only to people who share a ministry", async () => {
  const { image } = await setAccountPhoto(f.db, "ph-owner", await photo());
  expect(image).toMatch(/^\/api\/account\/photo\/ph-owner\?v=[0-9a-f]{12}$/);
  expect((await f.admin.query("select image from users where id='ph-owner'")).rows[0].image).toBe(image);
  const own = await readAccountPhoto(f.db, "ph-owner", "ph-owner");
  expect(own.mime).toBe("image/webp");
  const meta = await sharp(own.bytes).metadata();
  expect([meta.format, meta.width, meta.height]).toEqual(["webp", 256, 256]);
  expect(own.bytes.equals(await photo())).toBe(true);
  expect((await readAccountPhoto(f.db, "ph-mate", "ph-owner")).bytes.length).toBe(own.bytes.length);
  expect(await status(readAccountPhoto(f.db, "ph-stranger", "ph-owner"))).toBe(404);
  expect(await status(readAccountPhoto(f.db, "ph-owner", "ph-mate"))).toBe(404);
});
it("the app role cannot select the bytes, only the descriptors", async () => {
  await expect(withUser(f.db, "ph-owner", (tx) => tx.execute(sql`select photo from user_profiles`))).rejects.toThrow();
  const rows = await withUser(f.db, "ph-owner", async (tx) => (await tx.execute(sql`select photo_mime, photo_hash from user_profiles`)).rows);
  expect(rows[0]).toMatchObject({ photo_mime: "image/webp" });
});
it("refuses anything that is not a plain WebP or JPEG (PNG, text, empty)", async () => {
  expect(await status(setAccountPhoto(f.db, "ph-owner", Buffer.from("not an image")))).toBe(400);
  expect(await status(setAccountPhoto(f.db, "ph-owner", Buffer.alloc(0)))).toBe(400);
  expect(await status(setAccountPhoto(f.db, "ph-owner", await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } }).png().toBuffer()))).toBe(400);
});
it("removing clears the photo and users.image", async () => {
  await removeAccountPhoto(f.db, "ph-owner");
  expect((await f.admin.query("select image from users where id='ph-owner'")).rows[0].image).toBeNull();
  expect(await status(readAccountPhoto(f.db, "ph-mate", "ph-owner"))).toBe(404);
});

it("stores a plain JPEG (a browser that cannot write WebP) and serves it as one; a JPEG with notes is refused", async () => {
  const jpeg = Buffer.from(stripJpegMetadata(new Uint8Array(await sharp({ create: { width: 256, height: 256, channels: 3, background: "#336699" } }).jpeg().toBuffer()))!);
  await setAccountPhoto(f.db, "ph-owner", jpeg);
  const own = await readAccountPhoto(f.db, "ph-mate", "ph-owner");
  expect([own.mime, own.bytes.equals(jpeg)]).toEqual(["image/jpeg", true]);
  const noted = await sharp(jpeg).withExif({ IFD0: { Artist: "Synthetic Person" } }).jpeg().toBuffer();
  expect(await status(setAccountPhoto(f.db, "ph-owner", noted))).toBe(400);
  await removeAccountPhoto(f.db, "ph-owner");
});
