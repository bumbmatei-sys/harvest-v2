import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { appScreenReturn } from "@/lib/sign-in-destination";
import { requestSession } from "./request-session";
export async function pageSession(context:"default"|"personal"="default") {
  const session = await requestSession();
  if (!session) {
    // A link from a mail or a chat, opened after the session ran out, still arrives where it pointed.
    const path = (await headers()).get("x-harvest-path"), back = path && appScreenReturn.test(path) ? `back=${encodeURIComponent(path)}` : "";
    const query = [context==="personal"?"personal=1":"", back].filter(Boolean).join("&");
    redirect(query ? `/sign-in?${query}` : "/sign-in");
  }
  return session;
}
/** The session if signed in, otherwise null; never redirects (public pages). */
export async function optionalSession() {
  return requestSession();
}
