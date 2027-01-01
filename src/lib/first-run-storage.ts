/** What a tab keeps of an unfinished first run. It holds typed text, so it belongs to one person and goes at sign-out. */
export const firstRunKey = "harvest:first-run";
/**
 * The one typed word kept before anyone is signed in (founder's side: someone who leaves for the mail app and comes back to a reloaded page must not
 * start over): the email address asking for a code. This tab only, for as long as the code lives, gone at sign-in, sign-out and on another address.
 */
export const firstRunEmailKey = "harvest:first-run-email";
/** The life of a sign-in code (server/auth-otp-hash.ts `otpPolicy.expiresIn`; a test keeps them equal). */
export const firstRunEmailMs = 600_000;
export function keepTypedEmail(email: string, now = Date.now()) {
  try { if (email) sessionStorage.setItem(firstRunEmailKey, JSON.stringify({ email, at: now })); else forgetTypedEmail(); } catch { /* blocked storage */ }
}
export function forgetTypedEmail() { try { sessionStorage.removeItem(firstRunEmailKey); } catch { /* blocked storage */ } }
/** The address typed in this tab within the code's life; anything older or unreadable is removed. */
export function typedEmail(now = Date.now()): string {
  try {
    const kept = JSON.parse(sessionStorage.getItem(firstRunEmailKey) ?? "null") as { email?: unknown; at?: unknown } | null;
    if (kept && typeof kept.email === "string" && typeof kept.at === "number" && now - kept.at >= 0 && now - kept.at < firstRunEmailMs) return kept.email;
  } catch { /* unreadable */ }
  forgetTypedEmail();
  return "";
}
