type Env = Record<string, string | undefined>;

/** Pure env flag check for founder-only staging SES email delivery. No sending capability. */
export function stagingEmailEnabled(env: Env): boolean {
  return env.HARVEST_ENV === "staging" && env.VERCEL_ENV !== "production" && env.EMAIL_LIVE_STAGING === "1";
}
