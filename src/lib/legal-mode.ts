/**
 * The one switch for the legal pages (U13-09). The texts are drafts, so they are off on the production and staging sites whatever the settings say:
 * no page, no link, no question, nothing recorded.
 */
export const LEGAL_PAGES_PUBLISHED = false;

export function legalPagesEnabled(env: Record<string, string | undefined> = process.env) {
  if (!LEGAL_PAGES_PUBLISHED && (env.HARVEST_ENV === "production" || env.HARVEST_ENV === "staging" || env.VERCEL_ENV === "production" || env.VERCEL_TARGET_ENV === "production")) return false;
  return env.HARVEST_LEGAL_PAGES === "enabled";
}
