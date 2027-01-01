import { StagingEmailRefused, stagingEmailPayload, submitStagingEmail } from "../staging-email-transport";
import { createVerify } from "node:crypto";
import { z } from "zod";
import { callbackClockSkewMs, callbackTimestampValid, type NewsletterProvider, type NewsletterSubmission } from "./port";
import { sesDomainApiEnabled } from "./ses-credentials";
import { getDomainIdentity } from "./ses-domains";

export const LIVE_NEWSLETTER_ENABLED = false;
const tag = "harvest_delivery_id";

export function buildSesSend(message: NewsletterSubmission, configurationSet: string) {
  return stagingEmailPayload(message, message.from, configurationSet);
}

const notification = z.object({
  Type: z.literal("Notification"), Message: z.string(), MessageId: z.uuid(), Subject: z.string().optional(),
  Timestamp: z.iso.datetime(), TopicArn: z.string(), SignatureVersion: z.literal("2"), Signature: z.base64(),
  SigningCertURL: z.string(),
});

const subscriptionConfirmation = z.object({
  Type: z.literal("SubscriptionConfirmation"),
  Message: z.string(),
  MessageId: z.uuid(),
  SubscribeURL: z.string().url(),
  Timestamp: z.iso.datetime(),
  Token: z.string().min(1),
  TopicArn: z.string(),
  SignatureVersion: z.literal("2"),
  Signature: z.base64(),
  SigningCertURL: z.string(),
});

const eventPayload = z.object({
  eventType: z.enum(["Send", "Delivery", "Bounce", "Complaint"]),
  mail: z.object({ messageId: z.string().regex(/^[A-Za-z0-9_-]{1,255}$/), timestamp: z.iso.datetime(),
    tags: z.object({ [tag]: z.tuple([z.uuid()]) }) }),
  delivery: z.object({ timestamp: z.iso.datetime() }).optional(),
  bounce: z.object({ bounceType: z.string(), timestamp: z.iso.datetime() }).optional(),
  complaint: z.object({ timestamp: z.iso.datetime() }).optional(),
});

export type TrustedSns = {
  topicArn: string;
  // Preloaded trusted SNS certs only. No network or certificate discovery.
  certificates: ReadonlyMap<string, string>;
};

function verifySnsCertAndRegion(config: TrustedSns, signingCertUrl: string, topicArn: string, timestamp: string, now: Date): string | null {
  const topic = /^arn:aws:sns:([a-z0-9-]+):\d{12}:[A-Za-z0-9_-]+$/.exec(config.topicArn);
  if (!topic || topicArn !== config.topicArn || !callbackTimestampValid(Date.parse(timestamp), now)) return null;
  const prefix = "https://sns." + topic[1] + ".amazonaws.com/";
  if (!signingCertUrl.startsWith(prefix) ||
      !/^SimpleNotificationService-[a-fA-F0-9]+\.pem$/.test(signingCertUrl.slice(prefix.length))) return null;
  return config.certificates.get(signingCertUrl) ?? null;
}

function verifiedSnsEvent(config: TrustedSns, body: Uint8Array, now: Date) {
  if (body.byteLength > 8192) return null;
  try {
    const envelope = notification.parse(JSON.parse(Buffer.from(body).toString("utf8")));
    const cert = verifySnsCertAndRegion(config, envelope.SigningCertURL, envelope.TopicArn, envelope.Timestamp, now);
    if (!cert) return null;
    const fields = ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"] as const;
    const signed = fields.flatMap(name => envelope[name] === undefined ? [] : [name, envelope[name]]).join("\n") + "\n";
    if (!createVerify("RSA-SHA256").update(signed).verify(cert, envelope.Signature, "base64")) return null;

    return { envelope, event: eventPayload.parse(JSON.parse(envelope.Message)) };
  } catch { return null; }
}

/**
 * Verifies an SNS `SubscriptionConfirmation` payload using preloaded certs and region pinning.
 * Returns `{ topicArn, subscribeUrl, token }` strictly for operator review — performs NO network fetch.
 */
export function verifySnsSubscriptionConfirmation(
  config: TrustedSns,
  body: Uint8Array,
  now: Date,
): { topicArn: string; subscribeUrl: string; token: string } | null {
  if (body.byteLength > 8192) return null;
  try {
    const envelope = subscriptionConfirmation.parse(JSON.parse(Buffer.from(body).toString("utf8")));
    const cert = verifySnsCertAndRegion(config, envelope.SigningCertURL, envelope.TopicArn, envelope.Timestamp, now);
    if (!cert) return null;
    const fields = ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"] as const;
    const signed = fields.map(name => `${name}\n${envelope[name]}`).join("\n") + "\n";
    if (!createVerify("RSA-SHA256").update(signed).verify(cert, envelope.Signature, "base64")) return null;
    return {
      topicArn: envelope.TopicArn,
      subscribeUrl: envelope.SubscribeURL,
      token: envelope.Token,
    };
  } catch {
    return null;
  }
}

export function verifyCommunityEmailFeedback(config: TrustedSns, body: Uint8Array, now: Date) {
  const verified = verifiedSnsEvent(config, body, now);
  if (!verified) return null;
  const { envelope, event } = verified;
  const outcome = event.eventType === "Complaint" ? "complaint"
    : event.eventType !== "Bounce" ? null
    : event.bounce?.bounceType === "Permanent" ? "hard_bounce"
    : event.bounce?.bounceType === "Transient" ? "soft_bounce" : null;
  const timestamp = event.eventType === "Complaint" ? event.complaint?.timestamp : event.bounce?.timestamp;
  if (!outcome || !timestamp || Date.parse(timestamp) > now.getTime() + callbackClockSkewMs) return null;
  return { eventId: envelope.MessageId, deliveryId: event.mail.tags[tag][0], outcome };
}

export function sesAdapter(config: TrustedSns, submission?: {
  env: Record<string, string | undefined>;
  transport?: typeof fetch;
}): NewsletterProvider {
  return {
    async submit(message) {
      if (!submission) return { state: "failed" };
      try {
        const reference = await submitStagingEmail(submission.env, message, submission.transport);
        return { state: "accepted", reference };
      } catch (error) { return { state: error instanceof StagingEmailRefused ? "failed" : "unknown" }; }
    },
    verifyCallback(body, _headers, now) {
      const verified = verifiedSnsEvent(config, body, now);
      if (!verified) return null;
      const { envelope, event } = verified;
      const details = {
        Send: { type: "accepted", timestamp: event.mail.timestamp },
        Delivery: { type: "delivered", timestamp: event.delivery?.timestamp },
        Bounce: { type: "bounced", timestamp: event.bounce?.bounceType === "Permanent" ? event.bounce.timestamp : undefined },
        Complaint: { type: "complained", timestamp: event.complaint?.timestamp },
      } as const;
      const { type, timestamp } = details[event.eventType];
      if (!timestamp || Date.parse(timestamp) > now.getTime() + callbackClockSkewMs) return null;
      return { messageId: envelope.MessageId, signedAt: new Date(envelope.Timestamp), deliveryId: event.mail.tags[tag][0], reference: event.mail.messageId, type, at: new Date(timestamp) };
    },
    // Fails closed when SES_DOMAIN_API_ENABLED is off; never falls back to synthetic checks.
    async domain(domain) {
      if (!submission || !sesDomainApiEnabled(submission.env)) return null;
      try {
        const identity = await getDomainIdentity(submission.env, domain, { transport: submission.transport });
        const dkimOk = identity.dkimAttributes.status === "SUCCESS";
        const ownershipOk = identity.verifiedForSendingStatus || identity.verificationStatus === "SUCCESS";
        const bounceOk = identity.mailFromAttributes?.mailFromDomainStatus === "SUCCESS";
        return {
          ownership: ownershipOk,
          spf: bounceOk,
          dkim: dkimOk,
          bounce: bounceOk,
          // DMARC cannot be verified from SES identity status alone; DNS verifier owns it.
          dmarc: false,
        };
      } catch {
        return null;
      }
    },
  };
}
