import { randomUUID } from "node:crypto";
import type { MatrixFixture } from "./cases";

/** A synthetic listed minister with a photo, seeded directly: the role cases only need something the caller may see. */
export async function seedMinister({ admin }: MatrixFixture) {
  const user = `synthetic-minister-${randomUUID()}`, id = randomUUID();
  await admin.query("insert into users (id, name, email) values ($1, $1, $2)", [user, `${user}@example.invalid`]);
  await admin.query("insert into user_profiles (user_id, photo, photo_mime, photo_hash) values ($1, $2, 'image/webp', repeat('a', 64))", [user, Buffer.from("synthetic")]);
  await admin.query("insert into minister_profiles (user_id, id, display_name, roles, visibility, show_photo, adult_confirmed_at) values ($1, $2, 'Synthetic listed minister', '{teacher}', 'public', true, now())", [user, id]);
  return { ministerId: id };
}
