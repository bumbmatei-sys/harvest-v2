import { drizzle } from "drizzle-orm/node-postgres";
import { createPool } from "../src/db/pool";
import * as schema from "../src/db/schema";
import { sendBookingMails } from "../src/server/booking/send";

// The reminders: sends what is due now. TEST MODE ONLY, like booking itself (a local test database, HARVEST_BOOKING=synthetic and
// HARVEST_BOOKING_MAIL=synthetic): without those it does nothing. Run it every few minutes; no schedule is set up.
let pool: ReturnType<typeof createPool> | undefined;
try {
  pool = createPool(process.env.DATABASE_URL ?? "");
  console.log(JSON.stringify(await sendBookingMails(drizzle({ client: pool, schema }), 100)));
} catch { console.error("booking_mail_round_failed"); process.exitCode = 1; }
finally { await pool?.end(); }
