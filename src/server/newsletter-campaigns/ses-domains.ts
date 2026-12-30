import type { DomainRecord } from "./port";
import { loadSesControlCredentials, sesDomainApiEnabled, type SesEnv } from "./ses-credentials";
import { signAwsSigV4 } from "./ses-sigv4";

const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const subdomainLabelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export class SesDomainApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status?: number,
  ) {
    super(code);
    this.name = "SesDomainApiError";
  }
}

export type SesDomainClientOptions = {
  transport?: typeof fetch;
  now?: Date;
  signal?: AbortSignal;
};

export type SesDomainIdentityResult = {
  domain: string;
  identityType?: string;
  verifiedForSendingStatus: boolean;
  dkimAttributes: {
    status: string;
    tokens: string[];
    signingEnabled: boolean;
  };
  mailFromAttributes?: {
    mailFromDomain?: string;
    mailFromDomainStatus?: string;
    behaviorOnMxFailure?: string;
  };
  verificationStatus?: string;
};

function normalizeDomain(domain: string): string {
  const normalized = domain.trim().toLowerCase().replace(/\.$/, "");
  if (!domainPattern.test(normalized)) {
    throw new SesDomainApiError("SES_DOMAIN_INVALID");
  }
  return normalized;
}

async function sesControlRequest(
  env: SesEnv,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  payload: unknown | undefined,
  opts: SesDomainClientOptions = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  if (!sesDomainApiEnabled(env)) {
    throw new SesDomainApiError("SES_DOMAIN_API_DISABLED");
  }
  const creds = loadSesControlCredentials(env);
  const host = `email.${creds.region}.amazonaws.com`;
  const body = payload === undefined ? undefined : JSON.stringify(payload);
  const signed = await signAwsSigV4({
    method,
    host,
    path,
    body,
    contentType: body !== undefined ? "application/json" : undefined,
    credentials: {
      accessKeyId: creds.accessKeyId,
      secretAccessKey: creds.secretAccessKey,
      region: creds.region,
      service: "ses",
    },
    now: opts.now,
  });

  const transport = opts.transport ?? fetch;
  const response = await transport(signed.url, {
    method: signed.method,
    body: signed.body,
    redirect: "error",
    signal: opts.signal ?? AbortSignal.timeout(15_000),
    headers: signed.headers,
  });

  if (!response.ok) {
    let errorCode = `SES_DOMAIN_HTTP_${response.status}`;
    try {
      const errHeader = response.headers.get("x-amzn-errortype");
      if (errHeader) {
        errorCode = errHeader.split(":")[0].trim() || errorCode;
      }
      await response.body?.cancel();
    } catch {
      // Ignore body cancel errors on failed HTTP responses.
    }
    throw new SesDomainApiError(errorCode, response.status);
  }

  const text = await response.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: response.status, json };
}

function parseDomainIdentity(domain: string, json: Record<string, unknown>): SesDomainIdentityResult {
  const dkim = (json.DkimAttributes ?? {}) as Record<string, unknown>;
  const mailFrom = json.MailFromAttributes as Record<string, unknown> | undefined;
  const rawTokens = Array.isArray(dkim.Tokens) ? dkim.Tokens : [];
  const tokens = rawTokens.filter((t): t is string => typeof t === "string" && t.length > 0);

  return {
    domain,
    identityType: typeof json.IdentityType === "string" ? json.IdentityType : undefined,
    verifiedForSendingStatus: Boolean(json.VerifiedForSendingStatus),
    dkimAttributes: {
      status: typeof dkim.Status === "string" ? dkim.Status : "NOT_STARTED",
      tokens,
      signingEnabled: Boolean(dkim.SigningEnabled),
    },
    ...(mailFrom
      ? {
          mailFromAttributes: {
            mailFromDomain: typeof mailFrom.MailFromDomain === "string" ? mailFrom.MailFromDomain : undefined,
            mailFromDomainStatus:
              typeof mailFrom.MailFromDomainStatus === "string" ? mailFrom.MailFromDomainStatus : undefined,
            behaviorOnMxFailure:
              typeof mailFrom.BehaviorOnMxFailure === "string" ? mailFrom.BehaviorOnMxFailure : undefined,
          },
        }
      : {}),
    verificationStatus: typeof json.VerificationStatus === "string" ? json.VerificationStatus : undefined,
  };
}

/**
 * Registers a domain identity in SES v2 using control-plane credentials.
 */
export async function createDomainIdentity(
  env: SesEnv,
  domain: string,
  opts?: SesDomainClientOptions,
): Promise<SesDomainIdentityResult> {
  const normalized = normalizeDomain(domain);
  const { json } = await sesControlRequest(
    env,
    "POST",
    "/v2/email/identities",
    {
      EmailIdentity: normalized,
      DkimSigningAttributes: { NextSigningKeyLength: "RSA_2048_BIT" },
    },
    opts,
  );
  return parseDomainIdentity(normalized, json);
}

/**
 * Configures the custom MAIL FROM domain for bounce handling and SPF alignment.
 * Always sets `BehaviorOnMxFailure: "REJECT_MESSAGE"` so misconfigured bounce domains fail closed.
 */
export async function configureMailFrom(
  env: SesEnv,
  domain: string,
  mailFromSubdomain: string,
  opts?: SesDomainClientOptions,
): Promise<{ mailFromDomain: string }> {
  const normalized = normalizeDomain(domain);
  const label = mailFromSubdomain.trim().toLowerCase();
  if (!subdomainLabelPattern.test(label)) {
    throw new SesDomainApiError("SES_MAIL_FROM_INVALID");
  }
  const mailFromDomain = `${label}.${normalized}`;
  await sesControlRequest(
    env,
    "PUT",
    `/v2/email/identities/${encodeURIComponent(normalized)}/mail-from`,
    {
      MailFromDomain: mailFromDomain,
      BehaviorOnMxFailure: "REJECT_MESSAGE",
    },
    opts,
  );
  return { mailFromDomain };
}

/**
 * Fetches current SES v2 verification state, DKIM tokens, and MAIL FROM status.
 */
export async function getDomainIdentity(
  env: SesEnv,
  domain: string,
  opts?: SesDomainClientOptions,
): Promise<SesDomainIdentityResult> {
  const normalized = normalizeDomain(domain);
  const { json } = await sesControlRequest(
    env,
    "GET",
    `/v2/email/identities/${encodeURIComponent(normalized)}`,
    undefined,
    opts,
  );
  return parseDomainIdentity(normalized, json);
}

/**
 * Removes a domain identity from SES v2.
 */
export async function deleteDomainIdentity(
  env: SesEnv,
  domain: string,
  opts?: SesDomainClientOptions,
): Promise<{ deleted: true; domain: string }> {
  const normalized = normalizeDomain(domain);
  await sesControlRequest(
    env,
    "DELETE",
    `/v2/email/identities/${encodeURIComponent(normalized)}`,
    undefined,
    opts,
  );
  return { deleted: true, domain: normalized };
}

/**
 * Builds typed DNS records matching `port.ts`'s `DomainRecord[]` contract for real SES domains.
 */
export function buildRealDnsInstructions(
  domain: string,
  ownershipToken: string,
  dkimTokens: readonly string[],
  mailFromDomain: string,
  region: string,
): DomainRecord[] {
  const normalized = normalizeDomain(domain);
  const cleanMailFrom = mailFromDomain.trim().toLowerCase().replace(/\.$/, "");
  const cleanRegion = region.trim().toLowerCase();
  const records: DomainRecord[] = [
    {
      purpose: "ownership",
      type: "TXT",
      name: `_harvest-newsletter.${normalized}`,
      value: ownershipToken,
    },
    ...dkimTokens.slice(0, 3).map((token) => ({
      purpose: "dkim" as const,
      type: "CNAME" as const,
      name: `${token}._domainkey.${normalized}`,
      value: `${token}.dkim.amazonses.com`,
    })),
    {
      purpose: "spf",
      type: "TXT",
      name: cleanMailFrom,
      value: "v=spf1 include:amazonses.com ~all",
    },
    {
      purpose: "bounce",
      type: "MX",
      name: cleanMailFrom,
      value: `10 feedback-smtp.${cleanRegion}.amazonses.com`,
    },
    {
      purpose: "dmarc",
      type: "TXT",
      name: `_dmarc.${normalized}`,
      value: "v=DMARC1; p=none;",
    },
  ];
  return records;
}
