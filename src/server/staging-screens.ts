/**
 * Founder decision, 13 Dec 2026: staging shows every screen ("Turn everything on. How am I going to test all features if I don't see them?",
 * docs/plans/ministry-page-link-in-bio.md, "Staging: everything on").
 *
 * The staging Worker runs a production Next build (NODE_ENV=production) with HARVEST_ENV=staging (tests/cf07/prepare-staging.ts), so a gate that
 * reads only `NODE_ENV !== "production"` stays shut there. Screen gates call `screensOpen` instead: open in any non-production build and on the
 * staging Worker, shut on the production Worker (HARVEST_ENV=production, which cf-production.yml checks before every deploy) and on any Vercel
 * production deployment.
 *
 * Only visibility gates use this, plus the release of uploads whose malware scan was skipped (no scanner is wired yet; outside production a
 * skipped scan already releases them, and the staging Worker's own request settings already treat staging that way). Sending email, social posts,
 * payments, webhooks, AI model calls, public intake and background jobs keep their own checks and stay off on staging.
 */
export function stagingScreens(env: Record<string, string | undefined> = process.env) {
  return env.HARVEST_ENV === "staging" && env.VERCEL_ENV !== "production" && env.VERCEL_TARGET_ENV !== "production";
}

/** The screen gates' "not production" test: a non-production build, or the staging Worker. */
export function screensOpen(env: Record<string, string | undefined> = process.env) {
  return env.NODE_ENV !== "production" || stagingScreens(env);
}
