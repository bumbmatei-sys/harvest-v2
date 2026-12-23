import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { bioHandleSchema } from "../lib/link-in-bio";
import { ministerDirectoryEnabled } from "./minister-profile";
import { linkInBioEnabled } from "./link-in-bio-mode";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

// Public addresses (/@handle) share one namespace, kept by the database (0300). A ministry's is its link-in-bio handle; a person's belongs to
// their opt-in minister profile, so an account alone never has a public page.
const open = () => { if (!ministerDirectoryEnabled()) throw new AccessError(404, message("Errors.thisViewIsNotAvailable")); };
const refused = (reason: "handle_taken" | "handle_locked" | "no_profile") => new AccessError(409, message(
  reason === "handle_locked" ? "Errors.linkInBioHandleLocked" : reason === "handle_taken" ? "Errors.linkInBioHandleTaken" : "Errors.checkTheSuppliedDetails"), { reason });

export type PersonAddress = { handle: string | null; locked: boolean; webPage: boolean };

export async function getPersonAddress(db: Database, userId: string): Promise<PersonAddress> {
  open();
  const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ v: PersonAddress }>(sql`select public.person_address_get() as v`));
  return row.v;
}

const input = z.strictObject({ handle: bioHandleSchema });

export async function setPersonAddress(db: Database, userId: string, raw: unknown): Promise<PersonAddress> {
  open();
  const { handle } = input.parse(raw);
  const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ v: "ok" | "locked" | "no_profile" }>(sql`select public.person_address_set(${handle}) as v`))
    .catch((error: { cause?: { code?: string } }) => { if (error.cause?.code === "23505") throw refused("handle_taken"); throw error; });
  if (row.v !== "ok") throw refused(row.v === "locked" ? "handle_locked" : "no_profile");
  return getPersonAddress(db, userId);
}

// Switching the web page on needs its own confirmation: the directory's "public" meant signed-in people, this means anyone with the link.
const webInput = z.discriminatedUnion("on", [z.strictObject({ on: z.literal(true), confirm: z.literal(true) }), z.strictObject({ on: z.literal(false) })]);

export async function setPersonWebPage(db: Database, userId: string, raw: unknown): Promise<PersonAddress> {
  open();
  const { on } = webInput.parse(raw);
  const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ v: "ok" | "no_profile" | "no_address" }>(sql`select public.person_web_page_set(${on}) as v`));
  if (row.v !== "ok") throw new AccessError(409, message("Errors.checkTheSuppliedDetails"), { reason: row.v });
  return getPersonAddress(db, userId);
}

export type PublicPerson = {
  displayName: string; about: string; experience: string; roles: string[]; skills: string[]; languages: string[];
  country: string | null; region: string | null; travel: boolean; online: boolean; terms: string[];
  availability: "available" | "limited" | "not_accepting" | null; availableUntil: string | null;
};

/** What a visitor may read at a person's address, or null: web page off, unknown, hidden, church-only, paused and taken down all look the same. */
export async function publicPerson(db: Database, handle: string): Promise<PublicPerson | null> {
  if (!ministerDirectoryEnabled() || !bioHandleSchema.safeParse(handle).success) return null;
  const { rows: [row] } = await db.execute<{ v: PublicPerson | null }>(sql`select public.public_person(${handle}) as v`);
  return row.v;
}

/** True for a published page its owner set to Unlisted: it opens by its link but asks search engines not to index it. */
export async function bioIsUnlisted(db: Database, handle: string): Promise<boolean> {
  if (!linkInBioEnabled() || !bioHandleSchema.safeParse(handle).success) return false;
  const { rows: [row] } = await db.execute<{ v: string | null }>(sql`select public.bio_public_visibility(${handle}) as v`);
  return row.v === "unlisted";
}
