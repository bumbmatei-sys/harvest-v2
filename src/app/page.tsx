import { redirectToLanding } from "@/server/landing";

/** The app's start: the landing rule decides where a signed-in person goes (founder decisions, 17 Dec 2026). */
export default async function Home() {
  await redirectToLanding();
}
