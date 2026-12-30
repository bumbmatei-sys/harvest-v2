import { describe, expect, it } from "vitest";
import { sha256Hex, signAwsSigV4 } from "../../src/server/newsletter-campaigns/ses-sigv4";

describe("ses-sigv4", () => {
  const credentials = {
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    region: "eu-central-1",
    service: "ses",
  };
  const now = new Date("2026-12-30T10:00:00.000Z");

  it("signs POST requests with deterministic AWS4-HMAC-SHA256 headers", async () => {
    const body = JSON.stringify({ hello: "world" });
    const signed = await signAwsSigV4({
      method: "POST",
      host: "email.eu-central-1.amazonaws.com",
      path: "/v2/email/outbound-emails",
      body,
      contentType: "application/json",
      credentials,
      now,
    });

    expect(signed.url).toBe("https://email.eu-central-1.amazonaws.com/v2/email/outbound-emails");
    expect(signed.method).toBe("POST");
    expect(signed.amzDate).toBe("20261230T100000Z");
    expect(signed.contentSha256).toBe(await sha256Hex(body));
    expect(signed.headers["Content-Type"]).toBe("application/json");
    expect(signed.headers["X-Amz-Date"]).toBe("20261230T100000Z");
    expect(signed.headers["X-Amz-Content-Sha256"]).toBe(signed.contentSha256);
    expect(signed.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20261230\/eu-central-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("signs GET, PUT, and DELETE requests and canonicalizes query strings", async () => {
    const getReq = await signAwsSigV4({
      method: "GET",
      host: "email.eu-central-1.amazonaws.com",
      path: "/v2/email/identities/example.org",
      query: { z: "last", a: "first value", omitted: undefined },
      credentials,
      now,
    });
    expect(getReq.url).toBe("https://email.eu-central-1.amazonaws.com/v2/email/identities/example.org?a=first%20value&z=last");
    expect(getReq.headers["Content-Type"]).toBeUndefined();
    expect(getReq.contentSha256).toBe(await sha256Hex(""));
    expect(getReq.authorization).toContain("SignedHeaders=host;x-amz-content-sha256;x-amz-date");

    const putReq = await signAwsSigV4({
      method: "PUT",
      host: "email.eu-central-1.amazonaws.com",
      path: "/v2/email/identities/example.org/mail-from",
      body: JSON.stringify({ MailFromDomain: "bounce.example.org" }),
      contentType: "application/json",
      credentials,
      now,
    });
    expect(putReq.method).toBe("PUT");
    expect(putReq.authorization).not.toBe(getReq.authorization);

    const delReq = await signAwsSigV4({
      method: "DELETE",
      host: "email.eu-central-1.amazonaws.com",
      path: "/v2/email/identities/example.org",
      credentials,
      now,
    });
    expect(delReq.method).toBe("DELETE");
    expect(delReq.authorization).not.toBe(putReq.authorization);
  });

  it("changes signature when credentials, region, or body differ", async () => {
    const base = await signAwsSigV4({
      method: "POST",
      host: "email.eu-central-1.amazonaws.com",
      path: "/v2/email/identities",
      body: '{"EmailIdentity":"a.org"}',
      contentType: "application/json",
      credentials,
      now,
    });
    const diffBody = await signAwsSigV4({
      method: "POST",
      host: "email.eu-central-1.amazonaws.com",
      path: "/v2/email/identities",
      body: '{"EmailIdentity":"b.org"}',
      contentType: "application/json",
      credentials,
      now,
    });
    const diffSecret = await signAwsSigV4({
      method: "POST",
      host: "email.eu-central-1.amazonaws.com",
      path: "/v2/email/identities",
      body: '{"EmailIdentity":"a.org"}',
      contentType: "application/json",
      credentials: { ...credentials, secretAccessKey: "different-secret-key" },
      now,
    });

    expect(base.authorization).not.toBe(diffBody.authorization);
    expect(base.authorization).not.toBe(diffSecret.authorization);
  });
});
