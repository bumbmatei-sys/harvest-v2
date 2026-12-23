import { cookies } from "next/headers";
import { readerZoneFrom, zoneCookie } from "@/lib/reader-zone";

/** The reader's time zone on the server, once a first visit has set the cookie. */
export const readerZone = async () => readerZoneFrom((await cookies()).get(zoneCookie)?.value);
