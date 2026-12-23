import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { ministerProfiles } from "../db/schema";
import { message } from "../i18n/messages";
import { blankMinisterProfile, listingProblems, ministerProfileInput, type MinisterProfile } from "../lib/minister-profile";
import { AccessError } from "./permissions";
import { screensOpen } from "./staging-screens";
import { withUser } from "./tenancy";

/** The ministers directory stays off in production until listing real people is approved. Development and tests have it on. */
export function ministerDirectoryEnabled(env: Record<string, string | undefined> = process.env) {
  return screensOpen(env) && env.VERCEL_ENV !== "production" && env.HARVEST_ENV !== "production";
}
const open = () => { if (!ministerDirectoryEnabled()) throw new AccessError(404, message("Errors.thisViewIsNotAvailable")); };
const own = (userId: string) => eq(ministerProfiles.userId, userId);

function read(row: typeof ministerProfiles.$inferSelect): MinisterProfile {
  return { id: row.id, displayName: row.displayName, showPhoto: row.showPhoto, roles: row.roles as MinisterProfile["roles"], skills: row.skills, languages: row.languages,
    about: row.about, experience: row.experience, country: row.country, region: row.region, denomination: row.denomination as MinisterProfile["denomination"], denominationOther: row.denominationOther, travel: row.travel, online: row.online, availability: row.availability,
    availableUntil: row.availableUntil, terms: row.terms as MinisterProfile["terms"], visibility: row.visibility, paused: row.paused,
    adult: row.adultConfirmedAt !== null, suspended: row.suspendedAt !== null, updatedAt: row.updatedAt.toISOString() };
}

export async function getMinisterProfile(db: Database, userId: string) {
  open();
  const [row] = await withUser(db, userId, tx => tx.select().from(ministerProfiles).where(own(userId)));
  return { profile: row ? read(row) : null };
}

export async function saveMinisterProfile(db: Database, userId: string, raw: unknown, today = new Date().toISOString().slice(0, 10)) {
  open();
  const input = ministerProfileInput.parse(raw);
  const [problem] = listingProblems(input, today);
  if (problem) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"), { reason: problem });
  const { adult, ...fields } = input;
  const values = { ...fields, denominationOther: fields.denomination === "Other" ? fields.denominationOther : null, availableUntil: fields.availability === "not_accepting" ? null : fields.availableUntil, updatedAt: new Date() };
  const confirmed = adult ? sql`coalesce(${ministerProfiles.adultConfirmedAt}, now())` : null;
  const [row] = await withUser(db, userId, async tx => {
    // Take the account row first, the one account deletion holds: a save that waited for the deletion must not put a profile back.
    const { rows: present } = await tx.execute(sql`select 1 from users where id = ${userId} and email not like 'deleted-%@deleted.invalid' for key share`);
    if (!present.length) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    // Insert and update name only the columns a person may write (the takedown mark is Harvest staff's).
    const updated = await tx.update(ministerProfiles).set({ ...values, adultConfirmedAt: confirmed }).where(own(userId)).returning();
    if (updated.length) return updated;
    await tx.execute(sql`insert into minister_profiles (user_id, display_name, adult_confirmed_at) values (${userId}, ${values.displayName}, ${adult ? sql`now()` : null}) on conflict (user_id) do nothing`);
    return tx.update(ministerProfiles).set({ ...values, adultConfirmedAt: confirmed }).where(own(userId)).returning();
  });
  return { profile: read(row) };
}

export async function removeMinisterProfile(db: Database, userId: string) {
  open();
  await withUser(db, userId, async tx => {
    const removed = await tx.delete(ministerProfiles).where(own(userId)).returning({ id: ministerProfiles.id });
    if (removed.length) return;
    // A profile Harvest took down cannot be deleted by the app (only with the account): it is emptied and hidden, and the mark stays.
    const blank: Partial<ReturnType<typeof blankMinisterProfile>> = blankMinisterProfile("");
    delete blank.adult;
    await tx.update(ministerProfiles).set({ ...blank, adultConfirmedAt: null, updatedAt: new Date() }).where(own(userId));
  });
  return { profile: null };
}
