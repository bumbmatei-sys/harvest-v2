// Meetings booked without an account under the address an account has: "Download my data" holds them and deleting the account removes them.
// The database cannot work the fingerprint out, so the server says it for the one transaction.
import { eq, sql } from "drizzle-orm";
import type { Transaction } from "../../db/client";
import { users } from "../../db/schema";
import { addressHash } from "./link";
import { bookingKey } from "./mode";

export async function markBookingAddress(tx: Transaction, userId: string) {
  const key = bookingKey();
  if (!key) return;
  const [account] = await tx.select({ email: users.email, verified: users.emailVerified }).from(users).where(eq(users.id, userId));
  if (account?.verified) await tx.execute(sql`select set_config('app.booking_account', ${addressHash(key, account.email)}, true)`);
}
