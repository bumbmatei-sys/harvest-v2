import { cookies, headers } from "next/headers";
import { narrowCookie, narrowFrom, readerZoneFrom, zoneCookie } from "@/lib/reader-zone";

/** The reader's time zone on the server, once a first visit has set the cookie. */
export const readerZone = async () => readerZoneFrom((await cookies()).get(zoneCookie)?.value);

/** Whether this request carries a sign-in cookie (not whether it is still valid): only then is the reader's zone remembered. */
export const hasSignInCookie = async () => (await cookies()).getAll().some((cookie) => cookie.name.endsWith("session_token"));

/** Whether to draw for a phone before the browser has measured its screen. */
export const narrowScreen = async () => {
  const sent = await headers();
  return narrowFrom((await cookies()).get(narrowCookie)?.value, sent.get("sec-ch-ua-mobile"), sent.get("user-agent"));
};

/** Whether the browser says it is a phone. Unlike `narrowScreen` this says nothing about a narrow window on a computer. */
export const phoneDevice = async () => {
  const sent = await headers();
  return narrowFrom(undefined, sent.get("sec-ch-ua-mobile"), sent.get("user-agent"));
};
