import "server-only";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { bookingOverview, listBookings } from "@/server/booking/team";
import { uuidInput } from "@/lib/contact-input";

/** The signed-in member's booking screens. Null where the ministry is not theirs or booking is not open here. */
export async function loadBookings(tenantId: string, withComing = false) {
  const session = await pageSession();
  if (!uuidInput.safeParse(tenantId).success) return null;
  const db = getDb();
  try {
    const overview = await bookingOverview(db, session.user.id, tenantId);
    const coming = withComing ? (await listBookings(db, session.user.id, tenantId, "coming")).items : [];
    return { overview, coming };
  } catch (error) { if (error instanceof AccessError) return null; throw error; }
}
