import { randomUUID } from "node:crypto";
import { allowedAddress, StagingEmailRefused, submitStagingEmail } from "../staging-email-transport";

type Env = Record<string, string | undefined>;

export { StagingEmailRefused };

/** Checks whether an email address is on the staging test allowlist. */
export function isStagingTestRecipientAllowed(env: Env, address: string): boolean {
  return Boolean(allowedAddress(env, address));
}

/**
 * Founder-only staging self-test sender.
 * Transport enforces staging-only env flags and refuses any recipient not on `EMAIL_STAGING_ALLOWLIST`.
 */
export function sendStagingSelfTest(
  env: Env,
  mail: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    replyTo?: string;
    tenantName?: string;
  },
  transport: typeof fetch = fetch,
): Promise<string> {
  return submitStagingEmail(
    env,
    {
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      replyTo: mail.replyTo,
      headers: {},
      deliveryId: randomUUID(),
      tenantName: mail.tenantName,
    },
    transport,
  );
}
