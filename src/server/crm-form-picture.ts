import { sql } from "drizzle-orm";
import type { Database } from "../db/client";

export type FormPictureKind = "logo" | "cover";
/** The served form's own uploaded picture, for the signed redirect. Null for anything else, including a form that is not served. */
export async function crmFormPicture(db: Database, slug: string, kind: FormPictureKind) {
  const { rows: [row] } = await db.execute<{ v: { key: string; name: string; mime: "image/jpeg" | "image/png" | "image/webp" } | null }>(
    sql`select public.crm_form_public_picture(${slug}, ${kind}) as v`);
  return row?.v ?? null;
}
