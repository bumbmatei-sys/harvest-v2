import { describe, expect, it } from "vitest";
import {
  loadSesControlCredentials,
  loadSesSendingCredentials,
  SES_TENANT_MANAGEMENT_ENABLED,
  sesDomainApiEnabled,
} from "../../src/server/newsletter-campaigns/ses-credentials";

const baseEnv = {
  SES_ACCESS_KEY_ID: "AKIASENDKEY123456789",
  SES_SECRET_ACCESS_KEY: "send-secret",
  SES_CONTROL_ACCESS_KEY_ID: "AKIACTRLKEY987654321",
  SES_CONTROL_SECRET_ACCESS_KEY: "control-secret",
  SES_REGION: "eu-central-1",
  SES_FROM_ADDRESS: "news@ministry.org",
  SES_CONFIGURATION_SET: "harvest-newsletter",
};

describe("ses-credentials", () => {
  it("keeps native tenant management hard-off and domain API off by default", () => {
    expect(SES_TENANT_MANAGEMENT_ENABLED).toBe(false);
    expect(sesDomainApiEnabled({})).toBe(false);
    expect(sesDomainApiEnabled({ SES_DOMAIN_API_ENABLED: "0" })).toBe(false);
    expect(sesDomainApiEnabled({ SES_DOMAIN_API_ENABLED: "1" })).toBe(true);
    expect(sesDomainApiEnabled({ SES_DOMAIN_API_ENABLED: "1", VERCEL_ENV: "production" })).toBe(false);
  });

  it("loads distinct sending and control-plane credentials", () => {
    expect(loadSesSendingCredentials(baseEnv)).toEqual({
      accessKeyId: "AKIASENDKEY123456789",
      secretAccessKey: "send-secret",
      region: "eu-central-1",
      fromAddress: "news@ministry.org",
      configurationSet: "harvest-newsletter",
    });
    expect(loadSesControlCredentials(baseEnv)).toEqual({
      accessKeyId: "AKIACTRLKEY987654321",
      secretAccessKey: "control-secret",
      region: "eu-central-1",
    });
  });

  it("refuses credential reuse when sending and control access keys match", () => {
    const reused = { ...baseEnv, SES_CONTROL_ACCESS_KEY_ID: baseEnv.SES_ACCESS_KEY_ID };
    expect(() => loadSesSendingCredentials(reused)).toThrow("SES_CREDENTIAL_REUSE_REFUSED");
    expect(() => loadSesControlCredentials(reused)).toThrow("SES_CREDENTIAL_REUSE_REFUSED");
  });

  it("fails closed on missing or malformed credentials", () => {
    expect(() => loadSesSendingCredentials({ ...baseEnv, SES_REGION: "invalid" })).toThrow("SES_SENDING_CREDENTIALS_INVALID");
    expect(() => loadSesSendingCredentials({ ...baseEnv, SES_FROM_ADDRESS: "not-an-email" })).toThrow("SES_SENDING_CREDENTIALS_INVALID");
    expect(() => loadSesControlCredentials({ ...baseEnv, SES_CONTROL_SECRET_ACCESS_KEY: "" })).toThrow("SES_CONTROL_CREDENTIALS_INVALID");
    expect(() => loadSesControlCredentials({ ...baseEnv, SES_CONTROL_ACCESS_KEY_ID: "bad-key" })).toThrow("SES_CONTROL_CREDENTIALS_INVALID");
  });
});
