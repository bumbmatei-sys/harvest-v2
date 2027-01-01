export type SesEnv = Record<string, string | undefined>;

/**
 * Hard-off literal for SES v2 native Tenant Management API calls.
 * Must stay `false` until dedicated approval and provisioning are complete.
 */
export const SES_TENANT_MANAGEMENT_ENABLED = false;

const accessKeyPattern = /^[A-Z0-9]+$/;
const regionPattern = /^[a-z]{2}(?:-[a-z]+)+-\d+$/;
const addressPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const configSetPattern = /^[\w-]{1,64}$/;

export class SesCredentialsError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "SesCredentialsError";
  }
}

export type SesSendingCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  fromAddress: string;
  configurationSet: string;
};

export type SesControlCredentials = {
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
};

/**
 * Gate for SES v2 domain identity REST API calls.
 * Defaults OFF: requires explicit `SES_DOMAIN_API_ENABLED === "1"` and
 * refuses production Vercel environments unless explicitly re-approved.
 */
export function sesDomainApiEnabled(env: SesEnv): boolean {
  return env.SES_DOMAIN_API_ENABLED === "1" && env.VERCEL_ENV !== "production";
}

function assertSeparatedKeys(env: SesEnv): void {
  const sendKey = env.SES_ACCESS_KEY_ID?.trim();
  const controlKey = env.SES_CONTROL_ACCESS_KEY_ID?.trim();
  if (sendKey && controlKey && sendKey === controlKey) {
    throw new SesCredentialsError("SES_CREDENTIAL_REUSE_REFUSED");
  }
}

export function loadSesSendingCredentials(env: SesEnv): SesSendingCredentials {
  assertSeparatedKeys(env);
  const accessKeyId = env.SES_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.SES_SECRET_ACCESS_KEY?.trim() ?? "";
  const region = env.SES_REGION?.trim() ?? "";
  const fromAddress = env.SES_FROM_ADDRESS?.trim() ?? "";
  const configurationSet = env.SES_CONFIGURATION_SET?.trim() ?? "";

  if (!accessKeyId || !accessKeyPattern.test(accessKeyId)) {
    throw new SesCredentialsError("SES_SENDING_CREDENTIALS_INVALID");
  }
  if (!secretAccessKey) {
    throw new SesCredentialsError("SES_SENDING_CREDENTIALS_INVALID");
  }
  if (!region || !regionPattern.test(region)) {
    throw new SesCredentialsError("SES_SENDING_CREDENTIALS_INVALID");
  }
  if (!fromAddress || fromAddress.length > 254 || !addressPattern.test(fromAddress)) {
    throw new SesCredentialsError("SES_SENDING_CREDENTIALS_INVALID");
  }
  if (!configurationSet || !configSetPattern.test(configurationSet)) {
    throw new SesCredentialsError("SES_SENDING_CREDENTIALS_INVALID");
  }

  return { accessKeyId, secretAccessKey, region, fromAddress, configurationSet };
}

export function loadSesControlCredentials(env: SesEnv): SesControlCredentials {
  assertSeparatedKeys(env);
  const accessKeyId = env.SES_CONTROL_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.SES_CONTROL_SECRET_ACCESS_KEY?.trim() ?? "";
  const region = env.SES_REGION?.trim() ?? "";

  if (!accessKeyId || !accessKeyPattern.test(accessKeyId)) {
    throw new SesCredentialsError("SES_CONTROL_CREDENTIALS_INVALID");
  }
  if (!secretAccessKey) {
    throw new SesCredentialsError("SES_CONTROL_CREDENTIALS_INVALID");
  }
  if (!region || !regionPattern.test(region)) {
    throw new SesCredentialsError("SES_CONTROL_CREDENTIALS_INVALID");
  }

  return { accessKeyId, secretAccessKey, region };
}
