import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { LIVE_NEWSLETTER_ENABLED, sesAdapter, verifySnsSubscriptionConfirmation } from "../../src/server/newsletter-campaigns/ses-adapter";
import {
  buildRealDnsInstructions,
  configureMailFrom,
  createDomainIdentity,
  deleteDomainIdentity,
  getDomainIdentity,
} from "../../src/server/newsletter-campaigns/ses-domains";

const enabledEnv = {
  SES_DOMAIN_API_ENABLED: "1",
  SES_CONTROL_ACCESS_KEY_ID: "AKIACTRLKEY987654321",
  SES_CONTROL_SECRET_ACCESS_KEY: "control-secret",
  SES_ACCESS_KEY_ID: "AKIASENDKEY123456789",
  SES_SECRET_ACCESS_KEY: "send-secret",
  SES_REGION: "eu-central-1",
};

describe("ses-domains", () => {
  it("fails closed when SES_DOMAIN_API_ENABLED is not enabled", async () => {
    const spy = vi.fn(() => { throw new Error("network must not be called"); });
    await expect(createDomainIdentity({ ...enabledEnv, SES_DOMAIN_API_ENABLED: "0" }, "church.org", { transport: spy }))
      .rejects.toThrow("SES_DOMAIN_API_DISABLED");
    await expect(getDomainIdentity({}, "church.org", { transport: spy }))
      .rejects.toThrow("SES_DOMAIN_API_DISABLED");
    expect(spy).not.toHaveBeenCalled();
  });

  it("creates, configures MAIL FROM with REJECT_MESSAGE, fetches, and deletes a domain identity", async () => {
    const calls: Array<{ url: string; method: string; body?: string; auth: string }> = [];
    const transport: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : undefined;
      const auth = new Headers(init?.headers).get("Authorization") ?? "";
      calls.push({ url, method, body, auth });

      if (method === "POST" || method === "GET") {
        return new Response(
          JSON.stringify({
            IdentityType: "DOMAIN",
            VerifiedForSendingStatus: method === "GET",
            DkimAttributes: {
              Status: method === "GET" ? "SUCCESS" : "PENDING",
              Tokens: ["tok1", "tok2", "tok3"],
              SigningEnabled: true,
            },
            MailFromAttributes: {
              MailFromDomain: "bounce.church.org",
              MailFromDomainStatus: "SUCCESS",
              BehaviorOnMxFailure: "REJECT_MESSAGE",
            },
          }),
          { status: 200 },
        );
      }
      return new Response("", { status: 200 });
    };

    const created = await createDomainIdentity(enabledEnv, "Church.ORG.", { transport, now: new Date("2026-12-30T10:00:00Z") });
    expect(created.domain).toBe("church.org");
    expect(created.dkimAttributes.tokens).toEqual(["tok1", "tok2", "tok3"]);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].url).toBe("https://email.eu-central-1.amazonaws.com/v2/email/identities");
    expect(calls[0].auth).toContain("Credential=AKIACTRLKEY987654321/");

    const mailFrom = await configureMailFrom(enabledEnv, "church.org", "bounce", { transport });
    expect(mailFrom.mailFromDomain).toBe("bounce.church.org");
    expect(JSON.parse(calls[1].body!)).toEqual({
      MailFromDomain: "bounce.church.org",
      BehaviorOnMxFailure: "REJECT_MESSAGE",
    });

    const fetched = await getDomainIdentity(enabledEnv, "church.org", { transport });
    expect(fetched.verifiedForSendingStatus).toBe(true);
    expect(fetched.dkimAttributes.status).toBe("SUCCESS");

    const deleted = await deleteDomainIdentity(enabledEnv, "church.org", { transport });
    expect(deleted).toEqual({ deleted: true, domain: "church.org" });
    expect(calls[3].method).toBe("DELETE");
  });

  it("builds typed DNS instructions matching port.ts DomainRecord contract", () => {
    const records = buildRealDnsInstructions(
      "church.org",
      "harvest-verify=abc123",
      ["tok1", "tok2", "tok3"],
      "bounce.church.org",
      "eu-central-1",
    );
    expect(records).toEqual([
      { purpose: "ownership", type: "TXT", name: "_harvest-newsletter.church.org", value: "harvest-verify=abc123" },
      { purpose: "dkim", type: "CNAME", name: "tok1._domainkey.church.org", value: "tok1.dkim.amazonses.com" },
      { purpose: "dkim", type: "CNAME", name: "tok2._domainkey.church.org", value: "tok2.dkim.amazonses.com" },
      { purpose: "dkim", type: "CNAME", name: "tok3._domainkey.church.org", value: "tok3.dkim.amazonses.com" },
      { purpose: "spf", type: "TXT", name: "bounce.church.org", value: "v=spf1 include:amazonses.com ~all" },
      { purpose: "bounce", type: "MX", name: "bounce.church.org", value: "10 feedback-smtp.eu-central-1.amazonses.com" },
      { purpose: "dmarc", type: "TXT", name: "_dmarc.church.org", value: "v=DMARC1; p=none;" },
    ]);
  });

  it("keeps LIVE_NEWSLETTER_ENABLED hard-off and fails closed in sesAdapter.domain()", async () => {
    expect(LIVE_NEWSLETTER_ENABLED).toBe(false);
    const spy = vi.fn(() => { throw new Error("network must not be called"); });
    const adapterOff = sesAdapter({ topicArn: "", certificates: new Map() }, { env: {}, transport: spy });
    expect(await adapterOff.domain("church.org", [])).toBeNull();
    expect(spy).not.toHaveBeenCalled();

    const adapterOn = sesAdapter(
      { topicArn: "", certificates: new Map() },
      {
        env: enabledEnv,
        transport: async () =>
          new Response(
            JSON.stringify({
              VerifiedForSendingStatus: true,
              DkimAttributes: { Status: "SUCCESS", Tokens: ["t1"], SigningEnabled: true },
              MailFromAttributes: { MailFromDomain: "bounce.church.org", MailFromDomainStatus: "SUCCESS" },
            }),
            { status: 200 },
          ),
      },
    );
    expect(await adapterOn.domain("church.org", [])).toEqual({
      ownership: true,
      spf: true,
      dkim: true,
      bounce: true,
      dmarc: false,
    });
  });

  it("verifies SNS SubscriptionConfirmation offline with region pinning", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const topicArn = "arn:aws:sns:eu-central-1:123456789012:harvest-newsletter-events";
    const certUrl = "https://sns.eu-central-1.amazonaws.com/SimpleNotificationService-abcdef123456.pem";
    const now = new Date("2026-12-30T10:00:00.000Z");

    const fields = {
      Message: "Confirm subscription",
      MessageId: "11111111-1111-4111-8111-111111111111",
      SubscribeURL: "https://sns.eu-central-1.amazonaws.com/?Action=ConfirmSubscription&Token=tok123",
      Timestamp: now.toISOString(),
      Token: "tok123",
      TopicArn: topicArn,
      Type: "SubscriptionConfirmation",
    };
    const canonical = (["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"] as const)
      .map((k) => `${k}\n${fields[k]}`)
      .join("\n") + "\n";
    const signature = sign("RSA-SHA256", Buffer.from(canonical), privateKey).toString("base64");
    const payload = Buffer.from(JSON.stringify({ ...fields, SignatureVersion: "2", Signature: signature, SigningCertURL: certUrl }));

    const config = {
      topicArn,
      certificates: new Map([[certUrl, publicKey.export({ type: "spki", format: "pem" }).toString()]]),
    };

    expect(verifySnsSubscriptionConfirmation(config, payload, now)).toEqual({
      topicArn,
      subscribeUrl: fields.SubscribeURL,
      token: "tok123",
    });

    // Rejects wrong region cert URL
    const wrongRegion = Buffer.from(JSON.stringify({
      ...fields,
      SignatureVersion: "2",
      Signature: signature,
      SigningCertURL: "https://sns.us-east-1.amazonaws.com/SimpleNotificationService-abcdef123456.pem",
    }));
    expect(verifySnsSubscriptionConfirmation(config, wrongRegion, now)).toBeNull();
  });
});
