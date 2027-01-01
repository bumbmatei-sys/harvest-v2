import { loadSesControlCredentials, SES_TENANT_MANAGEMENT_ENABLED, type SesEnv } from "./ses-credentials";
import { signAwsSigV4 } from "./ses-sigv4";

const tenantIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeSesNamePattern = /^[a-z0-9][a-z0-9-]{0,63}$/;

export class SesTenantApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status?: number,
  ) {
    super(code);
    this.name = "SesTenantApiError";
  }
}

export type SesTenantClientOptions = {
  transport?: typeof fetch;
  now?: Date;
  signal?: AbortSignal;
  /**
   * Defaults to `SES_TENANT_MANAGEMENT_ENABLED` (`false`).
   * Production callers MUST omit this so native tenant API calls stay hard-off.
   */
  enabled?: boolean;
};

export type SesSendingStatus = "active" | "paused" | "suspended";

export type SesTenantStatus = {
  tenantName: string;
  tenantId?: string;
  sendingStatus: SesSendingStatus;
  rawStatus: string;
};

function assertTenantUuid(tenantId: string): string {
  const normalized = tenantId.trim().toLowerCase();
  if (!tenantIdPattern.test(normalized)) {
    throw new SesTenantApiError("SES_TENANT_ID_INVALID");
  }
  return normalized;
}

/** Deterministic, AWS-safe SES tenant name for a ministry workspace UUID. */
export function sesTenantName(tenantId: string): string {
  const name = `harvest-${assertTenantUuid(tenantId)}`;
  if (!safeSesNamePattern.test(name)) {
    throw new SesTenantApiError("SES_TENANT_NAME_INVALID");
  }
  return name;
}

/** Deterministic, AWS-safe SES configuration set name for a ministry workspace UUID. */
export function sesConfigurationSetName(tenantId: string): string {
  const name = `harvest-cs-${assertTenantUuid(tenantId)}`;
  if (!safeSesNamePattern.test(name)) {
    throw new SesTenantApiError("SES_CONFIG_SET_NAME_INVALID");
  }
  return name;
}

function mapSesSendingStatus(raw: string): SesSendingStatus {
  const upper = raw.trim().toUpperCase();
  if (upper === "ENABLED" || upper === "ACTIVE") return "active";
  if (upper === "REINSTATED") return "active";
  if (upper === "DISABLED" || upper === "PAUSED") return "paused";
  if (upper === "SUSPENDED") return "suspended";
  return "suspended";
}

function toSesSendingStatus(status: SesSendingStatus): "ENABLED" | "DISABLED" | "SUSPENDED" {
  if (status === "active") return "ENABLED";
  if (status === "paused") return "DISABLED";
  return "SUSPENDED";
}

async function sesTenantRequest(
  env: SesEnv,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  payload: unknown | undefined,
  opts: SesTenantClientOptions = {},
): Promise<{ status: number; json: Record<string, unknown> }> {
  const enabled = opts.enabled ?? SES_TENANT_MANAGEMENT_ENABLED;
  if (!enabled) {
    throw new SesTenantApiError("SES_TENANT_MANAGEMENT_DISABLED");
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
    let errorCode = `SES_TENANT_HTTP_${response.status}`;
    try {
      const errHeader = response.headers.get("x-amzn-errortype");
      if (errHeader) {
        errorCode = errHeader.split(":")[0].trim() || errorCode;
      }
      await response.body?.cancel();
    } catch {
      // Ignore body cancel errors.
    }
    throw new SesTenantApiError(errorCode, response.status);
  }

  const text = await response.text();
  const json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  return { status: response.status, json };
}

/** Builds the SES v2 CreateTenant request body with per-tenant bounce/complaint suppression enabled. */
export function buildEnsureSesTenantBody(tenantId: string) {
  return {
    TenantName: sesTenantName(tenantId),
    SuppressionAttributes: {
      SuppressedReasons: ["BOUNCE", "COMPLAINT"] as const,
    },
    Tags: [{ Key: "harvest_tenant_id", Value: assertTenantUuid(tenantId) }],
  };
}

/** Builds the SES v2 CreateConfigurationSet request body with per-tenant suppression enabled. */
export function buildCreateConfigurationSetBody(tenantId: string) {
  return {
    ConfigurationSetName: sesConfigurationSetName(tenantId),
    SuppressionOptions: {
      SuppressedReasons: ["BOUNCE", "COMPLAINT"] as const,
    },
    Tags: [{ Key: "harvest_tenant_id", Value: assertTenantUuid(tenantId) }],
  };
}

export async function ensureSesTenant(
  env: SesEnv,
  tenantId: string,
  opts?: SesTenantClientOptions,
): Promise<SesTenantStatus> {
  const name = sesTenantName(tenantId);
  const { json } = await sesTenantRequest(env, "POST", "/v2/email/tenants", buildEnsureSesTenantBody(tenantId), opts);
  const rawStatus = typeof json.SendingStatus === "string" ? json.SendingStatus : "ENABLED";
  return {
    tenantName: name,
    tenantId: typeof json.TenantId === "string" ? json.TenantId : undefined,
    sendingStatus: mapSesSendingStatus(rawStatus),
    rawStatus,
  };
}

export async function createConfigurationSet(
  env: SesEnv,
  tenantId: string,
  opts?: SesTenantClientOptions,
): Promise<{ configurationSetName: string }> {
  const body = buildCreateConfigurationSetBody(tenantId);
  await sesTenantRequest(env, "POST", "/v2/email/configuration-sets", body, opts);
  return { configurationSetName: body.ConfigurationSetName };
}

export async function associateTenantResource(
  env: SesEnv,
  tenantId: string,
  resourceArn: string,
  opts?: SesTenantClientOptions,
): Promise<{ associated: true; tenantName: string; resourceArn: string }> {
  const name = sesTenantName(tenantId);
  if (!resourceArn.startsWith("arn:aws:ses:")) {
    throw new SesTenantApiError("SES_RESOURCE_ARN_INVALID");
  }
  await sesTenantRequest(
    env,
    "POST",
    `/v2/email/tenants/${encodeURIComponent(name)}/resources`,
    { ResourceArn: resourceArn },
    opts,
  );
  return { associated: true, tenantName: name, resourceArn };
}

export async function getTenantStatus(
  env: SesEnv,
  tenantId: string,
  opts?: SesTenantClientOptions,
): Promise<SesTenantStatus> {
  const name = sesTenantName(tenantId);
  const { json } = await sesTenantRequest(env, "GET", `/v2/email/tenants/${encodeURIComponent(name)}`, undefined, opts);
  const rawStatus = typeof json.SendingStatus === "string" ? json.SendingStatus : "SUSPENDED";
  return {
    tenantName: name,
    tenantId: typeof json.TenantId === "string" ? json.TenantId : undefined,
    sendingStatus: mapSesSendingStatus(rawStatus),
    rawStatus,
  };
}

export async function setTenantSendingStatus(
  env: SesEnv,
  tenantId: string,
  status: SesSendingStatus,
  opts?: SesTenantClientOptions,
): Promise<{ tenantName: string; sendingStatus: SesSendingStatus }> {
  const name = sesTenantName(tenantId);
  await sesTenantRequest(
    env,
    "PUT",
    `/v2/email/tenants/${encodeURIComponent(name)}/sending-status`,
    { SendingStatus: toSesSendingStatus(status) },
    opts,
  );
  return { tenantName: name, sendingStatus: status };
}

export async function deleteSesTenant(
  env: SesEnv,
  tenantId: string,
  opts?: SesTenantClientOptions,
): Promise<{ deleted: true; tenantName: string }> {
  const name = sesTenantName(tenantId);
  await sesTenantRequest(env, "DELETE", `/v2/email/tenants/${encodeURIComponent(name)}`, undefined, opts);
  return { deleted: true, tenantName: name };
}
