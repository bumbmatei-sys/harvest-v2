-- A profile photo may also be a plain JPEG: a browser that cannot write WebP (iPhones) could not save one at all. Widens the check only; every stored
-- photo still satisfies it. The server takes a JPEG only with its picture data and nothing else (src/lib/plain-jpeg.ts).
ALTER TABLE "user_profiles" DROP CONSTRAINT "user_profile_photo";--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profile_photo" CHECK (("user_profiles"."photo" is null and "user_profiles"."photo_mime" is null and "user_profiles"."photo_hash" is null)
    or ("user_profiles"."photo" is not null and "user_profiles"."photo_mime" in ('image/webp', 'image/jpeg') and "user_profiles"."photo_hash" ~ '^[0-9a-f]{64}$' and octet_length("user_profiles"."photo") between 1 and 262144));
