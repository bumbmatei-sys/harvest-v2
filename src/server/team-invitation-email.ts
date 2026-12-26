import { appendFile } from "node:fs/promises";
import type { Locale } from "../i18n/locale";
import { runtimeEnv } from "../lib/env";
import { emailSender, mailConfigFromEnvironment } from "./email";
import { teamInvitationMail } from "./system-email";

export type TeamInvitationMail = Parameters<typeof teamInvitationMail>[0] & { to: string };

/**
 * The mail for an invitation to a ministry's team. While delivery is off (`live` false) nothing is sent: outside production, with a test mailbox
 * configured, the mail is written to a local file instead, and "Copy link" stays the way to hand the link over.
 */
export async function deliverTeamInvitation(invitation: TeamInvitationMail, locale: Locale, live: boolean) {
  const { to, ...facts } = invitation;
  if (live) return emailSender(mailConfigFromEnvironment()).send({ to, ...teamInvitationMail(facts, locale) });
  const mailbox = process.env.HARVEST_E2E_MAILBOX;
  if (!mailbox || runtimeEnv().NODE_ENV === "production") return;
  await appendFile(`${mailbox}.team-invitations`, `${JSON.stringify({ to, ...teamInvitationMail(facts, locale) })}\n`, { mode: 0o600 });
}
