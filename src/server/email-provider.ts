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
    replyTo?: string | { name: string; email: string };
  }): Promise<{ messageId: string }>;
}

export type MailConfig =
  | { provider?: "resend"; apiKey: string; from: string }
  | { provider: "cloudflare"; binding: SendEmailBinding; from: string };

const address = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
/** `Name <address>` or a bare address, as EMAIL_FROM holds it. */
export function parseSender(value: string) {
  const match = /^\s*(?:"?([^"<>\r\n]*?)"?\s*<([^<>\s]+)>|([^<>\s]+))\s*$/.exec(value);
  const email = match?.[2] ?? match?.[3];
  if (!email || !address.test(email)) throw new Error("EMAIL_FROM_INVALID");
  return { name: match?.[1]?.trim() ?? "", email };
}
