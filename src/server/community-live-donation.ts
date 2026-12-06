import "server-only";

import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { communitySlug } from "./communities";
import { communityLiveEnabled } from "./community-live";
import { eventHttpsLink } from "./events";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

const input = z.strictObject({ url: eventHttpsLink.refine((url) => url.startsWith("https://")).nullable() });

export async function liveDonationLink(db: Database, user: string, slug: string, eventId: string, write?: { body: unknown }) {
  const notFound = () => new AccessError(404, message("Errors.communityNotFound"));
  if (!communityLiveEnabled()) throw notFound();
  const parsedSlug = communitySlug.parse(slug), id = z.uuid().parse(eventId);
  const url = write ? input.parse(write.body).url : null;
  const { rows: [{ result }] } = await withUser(db, user, (tx) =>
    tx.execute<{ result: { url: string | null } | null }>(sql`select public.community_live_donation_link(
      ${parsedSlug}, ${id}::uuid, ${Boolean(write)}, ${url}) as result`));
  if (result === null) throw notFound();
  return result;
}
