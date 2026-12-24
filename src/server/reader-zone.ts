import { cookies } from "next/headers";
import { readerZoneFrom, zoneCookie } from "@/lib/reader-zone";

/** The reader's time zone on the server, once a first visit has set the cookie. */
export const readerZone = async () => readerZoneFrom((await cookies()).get(zoneCookie)?.value);

/** Whether this request carries a sign-in cookie (not whether it is still valid): only then is the reader's zone remembered. */
export const hasSignInCookie = async () => (await cookies()).getAll().some((cookie) => cookie.name.endsWith("session_token"));
