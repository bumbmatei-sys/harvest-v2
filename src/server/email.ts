import { message } from "../i18n/messages";
import type { Locale } from "../i18n/locale";
import { Resend } from "resend";
import { requiredEnv } from "../lib/env";
import { supportEmail } from "../lib/support";
import {
  maskAddress, parseSender, readEmailProvider, replyAddress, syntheticTestAddress,
  type EmailProvider, type MailConfig, type SendEmailBinding, type StagingRealSignInMail,
} from "./email-provider";
export * from "./email-provider";

/**
 * Transactional email (sign-in codes, Connect invitations) behind one provider-neutral sender.
 * EMAIL_PROVIDER picks the adapter: "resend" (the default, today's path) or "cloudflare" (the Workers `send_email`
 * binding of Cloudflare Email Service). The From comes from EMAIL_FROM and the Reply-To from EMAIL_REPLY_TO, else the
 * sender; nothing here names a real address. Never log an address, a code or a message body: failures log only the provider and a fixed reason.
 * Runbook: docs/runbooks/email-sending.md.
 */
export interface TransactionalMail {
  to: string;
  subject: string;
  text: string;
  /** Provider-side de-duplication. Resend honours it; Cloudflare has none, see the runbook. */
  idempotencyKey?: string;
  signal?: AbortSignal;
}
export interface EmailSender {
  readonly provider: EmailProvider;
  send(mail: TransactionalMail): Promise<void>;
}

function failed(provider: EmailProvider, reason: string): never {
  // Provider errors can echo the recipient, so they are never logged or rethrown.
  console.error("email_delivery_failed", { provider, reason });
  throw new Error("EMAIL_DELIVERY_FAILED");
}

type ResendClient = Pick<Resend, "emails">;
export function resendSender(config: { apiKey: string; from: string; replyTo?: string }, client: (key: string) => ResendClient = (key) => new Resend(key)): EmailSender {
  const { email } = parseSender(config.from);
  return {
    provider: "resend",
    async send(mail) {
      let error: unknown;
      try {
        ({ error } = await client(config.apiKey).emails.send(
          { from: config.from, replyTo: config.replyTo ?? email, to: mail.to, subject: mail.subject, text: mail.text },
          { ...(mail.idempotencyKey && { idempotencyKey: mail.idempotencyKey }), ...(mail.signal && { signal: mail.signal }) }));
      } catch { failed("resend", "request_failed"); }
      if (error) failed("resend", "rejected");
    },
  };
}

export function cloudflareSender(config: { binding: SendEmailBinding; from: string; replyTo?: string }): EmailSender {
  if (typeof config.binding?.send !== "function") throw new Error("EMAIL_CONFIGURATION_INVALID");
  const sender = parseSender(config.from);
  const from = sender.name ? sender : sender.email;
  return {
    provider: "cloudflare",
    async send(mail) {
      // The binding takes no abort signal: stop before sending, never after.
      if (mail.signal?.aborted) failed("cloudflare", "aborted");
      try {
        await config.binding.send({ from, replyTo: config.replyTo ?? sender.email, to: mail.to, subject: mail.subject, text: mail.text });
      } catch { failed("cloudflare", "rejected"); }
    },
  };
}

/** The adapter EMAIL_PROVIDER selected. */
export function emailSender(config: MailConfig): EmailSender {
  return config.provider === "cloudflare" ? cloudflareSender(config) : resendSender(config);
}

/** Outside a Worker (Node server, tests) only Resend is available: the Cloudflare binding exists only in a Worker. */
export function mailConfigFromEnvironment(env: Record<string, string | undefined> = process.env): MailConfig {
  if (readEmailProvider(env.EMAIL_PROVIDER) === "cloudflare") throw new Error("EMAIL_CONFIGURATION_INVALID");
  return { provider: "resend", apiKey: env.RESEND_API_KEY || requiredEnv("RESEND_API_KEY"), from: env.EMAIL_FROM || requiredEnv("EMAIL_FROM"),
    replyTo: replyAddress(env.EMAIL_REPLY_TO) };
}

/**
 * Where a sign-in code goes. Without the staging real-email setting (production, local, staging with the secret
 * cleared): the configured sender, as before. With it: synthetic test recipients keep the configured sender (the
 * staging mailbox), an allowlisted address goes to the real Cloudflare sender, and anyone else is refused.
 */
export type SignInRoute = "configured" | "real" | "refused";
export function signInRoute(to: string, staging?: StagingRealSignInMail | null): SignInRoute {
  if (!staging) return "configured";
  const address = to.trim().toLowerCase();
  if (syntheticTestAddress(address)) return "configured";
  return staging.allowlist.includes(address) ? "real" : "refused";
}

export async function sendSignInCode(email: string, otp: string, locale: Locale = "en", config?: MailConfig, staging?: StagingRealSignInMail | null) {
  await sendCodeMail(email, message("Email.signInSubject", undefined, locale), message("Email.signInBody", { otp }, locale), config, staging);
}

/** The code that confirms a new sign-in address (Settings → Account). Same routing and failure behaviour as a sign-in code. */
export async function sendEmailChangeCode(email: string, code: string, locale: Locale = "en", config?: MailConfig, staging?: StagingRealSignInMail | null) {
  await sendCodeMail(email, message("Email.changeEmailSubject", undefined, locale), message("Email.changeEmailBody", { code }, locale), config, staging);
}

/** Tells the address an account had that its sign-in email changed. The new address is not named. Same routing as a sign-in code. */
export async function sendEmailChangedNotice(email: string, locale: Locale = "en", config?: MailConfig, staging?: StagingRealSignInMail | null) {
  const support = supportEmail();
  await sendCodeMail(email, message("Email.changedSubject", undefined, locale), support ? message("Email.changedBody", { support }, locale) : message("Email.changedBodyNoAddress", undefined, locale), config, staging);
}

async function sendCodeMail(email: string, subject: string, text: string, config?: MailConfig, staging?: StagingRealSignInMail | null) {
  const route = signInRoute(email, staging);
  try {
    if (route === "refused") {
      console.warn("staging_sign_in_email_refused");
      throw new Error("EMAIL_RECIPIENT_REFUSED");
    }
    await emailSender(route === "real" ? staging!.mail : config ?? mailConfigFromEnvironment()).send({ to: email, subject, text });
    if (route === "real") console.log("staging_real_sign_in_email_sent", { to: maskAddress(email) });
  } catch {
    throw new Error(message("Errors.emailDeliveryFailedPleaseTryAgainLater"));
  }
}
