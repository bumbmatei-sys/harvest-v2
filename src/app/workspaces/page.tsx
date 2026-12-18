import { redirectToLanding } from "@/server/landing";

/** The old "Your ministries" list is gone: this address now sends people through the landing rule, so bookmarks still work. */
export default async function Workspaces() {
  await redirectToLanding();
}
