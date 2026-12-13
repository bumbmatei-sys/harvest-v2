import "server-only";
import { redirect } from "next/navigation";
import { requestSession } from "./request-session";
export async function pageSession(context:"default"|"personal"="default") {
  const session = await requestSession();
  if (!session) redirect(context==="personal"?"/sign-in?personal=1":"/sign-in");
  return session;
}
/** The session if signed in, otherwise null; never redirects (public pages). */
export async function optionalSession() {
  return requestSession();
}
