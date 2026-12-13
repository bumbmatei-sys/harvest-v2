import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { getAuth } from "./auth-instance";

/**
 * The signed-in session for the page being rendered, looked up once per request (Phase 8 speed). The root layout, the ministry layout and the
 * page each need it; React's request cache makes the three share one lookup instead of three. Outside a page render (route handlers, jobs)
 * React's cache does not apply and every call looks the session up again. The session itself is still read from the database on every
 * request (the cookie cache stays off), so a revoked session is refused on the next request as before.
 */
export const requestSession = cache(async () => getAuth().api.getSession({ headers: await headers() }));
