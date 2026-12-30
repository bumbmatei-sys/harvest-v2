import { signAwsSigV4 } from "./newsletter-campaigns/ses-sigv4";

type Env = Record<string, string | undefined>;

const sendPath = "/v2/email/outbound-emails";
const addressPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export function stagingEmailEnabled(env: Env) {
  return env.HARVEST_ENV === "staging" && env.VERCEL_ENV !== "production" && env.EMAIL_LIVE_STAGING === "1";
}

export function allowedAddress(env: Env, value: string) {
  const address = value.trim();
  const allowlist = (env.EMAIL_STAGING_ALLOWLIST ?? "").split(/[\s,]+/);
  return address.length <= 254 && addressPattern.test(address) && allowlist.includes(address) ? address : null;
}

type Mail = {
  to: string; subject: string; text: string; html?: string; replyTo?: string;
  headers: Record<string, string>; deliveryId: string; signal?: AbortSignal; tenantName?: string;
};

export function stagingEmailPayload(mail: Mail, from: string, configurationSet: string) {
  const data = (Data: string) => ({ Data, Charset: "UTF-8" });
  return {
    FromEmailAddress: from,
    Destination: { ToAddresses: [mail.to] },
    ReplyToAddresses: mail.replyTo ? [mail.replyTo] : undefined,
    ConfigurationSetName: configurationSet,
    ...(mail.tenantName ? { TenantName: mail.tenantName } : {}),
    // Delivery correlation for the existing newsletter verifier and community feedback when #322 lands.
    EmailTags: [{ Name: "harvest_delivery_id", Value: mail.deliveryId }],
    Content: { Simple: {
      Subject: data(mail.subject),
      Body: { Text: data(mail.text), Html: mail.html === undefined ? undefined : data(mail.html) },
      Headers: Object.entries(mail.headers).map(([Name, Value]) => ({ Name, Value })),
    } },
  };
}

export class StagingEmailRefused extends Error {
  constructor() { super("STAGING_EMAIL_REFUSED"); }
}

/** Shared by the community sender and the newsletter provider port. Tests inject a loopback-only transport. */
export async function submitStagingEmail(env: Env, mail: Mail, transport: typeof fetch = fetch, now = new Date()) {
  const to = allowedAddress(env, mail.to);
  const { SES_ACCESS_KEY_ID: key, SES_SECRET_ACCESS_KEY: secret, SES_REGION: region,
    SES_FROM_ADDRESS: from, SES_CONFIGURATION_SET: configurationSet } = env;
  if (!stagingEmailEnabled(env) || !to || !key || !secret || !region || !from || !configurationSet ||
      !/^[A-Z0-9]+$/.test(key) || !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region) ||
      !addressPattern.test(from) || !/^[\w-]{1,64}$/.test(configurationSet) ||
      !/^[\w-]{1,256}$/.test(mail.deliveryId)) throw new StagingEmailRefused();

  const host = `email.${region}.amazonaws.com`;
  const body = JSON.stringify(stagingEmailPayload({ ...mail, to }, from, configurationSet));
  const signed = await signAwsSigV4({
    method: "POST",
    host,
    path: sendPath,
    body,
    contentType: "application/json",
    credentials: { accessKeyId: key, secretAccessKey: secret, region, service: "ses" },
    now,
  });
  const response = await transport(signed.url, {
    method: signed.method,
    body: signed.body,
    redirect: "error",
    signal: mail.signal ?? AbortSignal.timeout(15_000),
    headers: signed.headers,
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status >= 400 && response.status < 500 && response.status !== 408) throw new StagingEmailRefused();
    throw new Error("STAGING_EMAIL_SEND_FAILED");
  }
  const receipt = await response.json() as { MessageId?: unknown };
  if (typeof receipt.MessageId !== "string" || !/^[\w-]{1,255}$/.test(receipt.MessageId)) {
    throw new Error("STAGING_EMAIL_RECEIPT_UNAVAILABLE");
  }
  return receipt.MessageId;
}
