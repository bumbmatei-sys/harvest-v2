import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../../db/client";

/** A plain grey picture with a crossed-out image mark: what a deleted picture's address answers with, so nothing shows a broken image. */
const placeholder = "iVBORw0KGgoAAAANSUhEUgAAAoAAAAFoAQMAAAD9/NgSAAAABlBMVEXu7/GgprD3MxdyAAACjElEQVR42u3ZP27UQBzF8WevSYyEFJcgRcooJ+AEZHIDjsBNbBrEMXITvDnBVpTISBQUFFOkcDGMKZb1puNZegXF+9TWV/7z89jeBczMzMzMzMzMzMzMzMzMzMzMzMzMzP43g7hXjf/cpN4UrIM42HTiYJskwX75a+gmyZU49RbcSa7y5alX0Etm5eoUzFWB4hyuV/ap1gTX2UtNlgSxr45C+1MSjHE9+EkSXM4Hv5dc5fOV6HeDYg+fBRtI7+WqtNpgnTttsJmhDRKL17YgtXhxwXfHMRxlwf0AAHFQBStEANxqWHMbBQC7Igs26AAwixd7Dn8AQDvLgu23FkB30O3hF3pqtgw2NTVbgtwzlAveA6iKLjjfzkCdhXt4zS5eZDAjkYsXGSyYyMWLDC4Y2TFEQ21198iOIXcG16fpzaAbbHIM+eBFFge5xWtDsEviYHgQB9mpoYPsB0Atnho6SC5efJBcvPgguXjxQfqzkQ2SixcfjJ/Ewf6lNliVbpQGL3II7JsauXhNHV68WWR72KXUon2vO+Tw8NTg7WfdIceh2iGSGzNPvQIsw1JkT72qAMM9PsrOYZ2B8fb3OKiCzQwcrvMUVcE2ATPmFFTBbgIyku7zNoxAwZRlwTgAyxCLLNgfP1YWVfD4DP1K/aZbs2MI/AJGUfDV6fJOoiD75kUHwyQOxigN5k0/vRLB+fzmFaDwYbfew3eSPZzOb15Rsoe4mja8dTLPne77sn70ScYmPJ4/SyX69cf7WRMsN6dgkhxyVdbxO0iCdY7asblM0N56r9XBLYsX9+fCCK1t01wTUyMO0p+NbLCZxcE2iYPzJA5m9dRUMDMzMzMzMzMzMzMzMzMzMzMzMzN77g9UuNAqDoky2gAAAABJRU5ErkJggg==";

export const gonePicture = () => new Response(Buffer.from(placeholder, "base64"), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });

/** True only for a picture that was deleted from Files; anything else (unknown, private, unpublished) stays unsaid. */
export async function pictureWasDeleted(db: Database, fileId: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(fileId)) return false;
  const { rows } = await db.execute<{ gone: boolean }>(sql`select public.file_is_deleted(${fileId}::uuid) as gone`);
  return rows[0]?.gone === true;
}
