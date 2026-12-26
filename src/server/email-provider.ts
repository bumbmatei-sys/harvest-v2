// Transactional email settings, kept apart from the senders so settings code can read them without importing a
// provider (scripts/source-guards.ts treats any importer of ./email as a sender). Runbook: docs/runbooks/email-sending.md.
export const emailProviders = ["resend", "cloudflare"] as const;
export type EmailProvider = (typeof emailProviders)[number];

/** Read EMAIL_PROVIDER. Unset or empty means "resend", so a deploy that does not name it changes nothing. */
export function readEmailProvider(value: string | undefined): EmailProvider {
  const name = value?.trim() ?? "";
  if (!name) return "resend";
  if ((emailProviders as readonly string[]).includes(name)) return name as EmailProvider;
  throw new Error("EMAIL_PROVIDER_INVALID");
}

/** The part of the Workers `send_email` binding (SendEmail in @cloudflare/workers-types) this app uses. */
export interface SendEmailBinding {
  send(message: {
    from: string | { name: string; email: string };
    to: string;
    subject: string;
    text: string;
    html?: string;
    replyTo?: string | { name: string; email: string };
  }): Promise<{ messageId: string }>;
}

export type MailConfig = (
  | { provider?: "resend"; apiKey: string; from: string }
  | { provider: "cloudflare"; binding: SendEmailBinding; from: string }
) & { /** Where replies go (EMAIL_REPLY_TO). Unset: the sender. */ replyTo?: string };

const address = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
/** `Name <address>` or a bare address, as EMAIL_FROM holds it. */
export function parseSender(value: string) {
  const match = /^\s*(?:"?([^"<>\r\n]*?)"?\s*<([^<>\s]+)>|([^<>\s]+))\s*$/.exec(value);
  const email = match?.[2] ?? match?.[3];
  if (!email || !address.test(email)) throw new Error("EMAIL_FROM_INVALID");
  return { name: match?.[1]?.trim() ?? "", email };
}

/** EMAIL_REPLY_TO, its own setting beside the sender. Empty means replies go to the sender; anything that is not one address refuses the setting. */
export function replyAddress(value: string | undefined): string | undefined {
  if (!value?.trim()) return undefined;
  try { return parseSender(value).email; } catch { throw new Error("EMAIL_REPLY_TO_INVALID"); }
}

/**
 * Staging only (founder approval, 12 Dec 2026): sign-in codes for the addresses in the STAGING_REAL_EMAIL_ALLOWLIST
 * Worker secret are sent for real through the Cloudflare binding. The list is never committed; clearing the secret
 * turns the path off. No other email kind can use it: only sendSignInCode takes it. Runbook: docs/runbooks/email-sending.md.
 */
export interface StagingRealSignInMail {
  allowlist: readonly string[];
  mail: Extract<MailConfig, { provider: "cloudflare" }>;
}

/** The synthetic staging test recipients the harness mailbox accepts (tests/cf03/harness-worker.ts). */
export const syntheticTestAddress = (to: string) => /^[0-9a-f-]{36}@example\.invalid$/.test(to);

/** Comma- or space-separated addresses, lowercased; any entry that is not an address refuses the whole list. */
export function parseEmailAllowlist(value: string | undefined): string[] {
  const entries = (value ?? "").split(/[\s,]+/).map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  if (entries.some((entry) => entry.length > 254 || !address.test(entry))) throw new Error("EMAIL_ALLOWLIST_INVALID");
  return [...new Set(entries)];
}

/** For logs: first letter of the mailbox and of the domain, and the top-level domain (`f***@g***.com`). */
export function maskAddress(to: string) {
  const at = to.lastIndexOf("@");
  if (at < 1) return "***";
  const domain = to.slice(at + 1);
  const dot = domain.lastIndexOf(".");
  return `${to[0]}***@${domain[0] ?? ""}***${dot > 0 ? domain.slice(dot) : ""}`;
}
