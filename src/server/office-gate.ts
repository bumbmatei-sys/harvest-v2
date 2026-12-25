import "server-only";
import { notFound } from "next/navigation";
import { communitiesEnabled } from "./communities-mode";
import type { OfficeDeps } from "./office-provider/connections";
import type { Database } from "../db/client";
import { releaseOfficeAccounts } from "./office-provider/release";
import { FakeOfficeProvider } from "./office-provider/fake-provider";
import { OfficeMailReview } from "./office-provider/review";
import { screensOpen } from "./staging-screens";

export function officeGateOpen(env: Record<string, string | undefined> = process.env) {
  return screensOpen(env) && env.VERCEL_ENV !== "production" && communitiesEnabled(env);
}

let synthetic: OfficeDeps | undefined;
export function officeRouteDeps(): OfficeDeps | null {
  if (!officeGateOpen()) return null;
  const now = () => new Date();
  const credential = { secret: "harvest-office-test-credential" };
  synthetic ??= { credential, provider: new FakeOfficeProvider(credential.secret, now, true), now, review: new OfficeMailReview(now), calendarWrites: true, fileExports: true,
    ...(process.env.NODE_ENV === "development" && { demoOutbox: true as const }) };
  return synthetic;
}

/** The Office screens follow the same gate as the routes: not in production, and only while Communities are on. */
export const officeScreensEnabled = officeGateOpen;
/** Office pages answer 404 before any session work while the gate is closed. */
export function requireOfficeScreens() { if (!officeGateOpen()) notFound(); }

/** After someone leaves or loses the Office right: disconnect at the provider at once what the database noted. A failure leaves the note for later. */
export async function releaseOfficeNow(db: Database) {
  const deps = officeRouteDeps();
  // A few only: this runs inside someone's request. The rest waits for the scheduled runner.
  if (deps) await releaseOfficeAccounts(db, deps, 3).catch(() => undefined);
}
