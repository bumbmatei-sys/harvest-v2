import { readFile } from "node:fs/promises";
import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../../src/server/http", async original => {
  const { AccessError } = await import("../../src/server/permissions");
  return { ...await original<typeof import("../../src/server/http")>(), verifiedUser: async () => { throw new AccessError(401, "Sign in"); } };
});
vi.mock("../../src/db/client", async original => ({
  ...await original<typeof import("../../src/db/client")>(),
  getDb: vi.fn(() => { throw new Error("Finance DB must stay unopened"); }),
}));
import { ministryApplicationFee, paymentPolicy } from "../../src/lib/ministry-payments";
import { CONNECT_LIVE_ENABLED, CONNECT_WEBHOOK_SECRET, fakePaymentProvider, selectMinistryPaymentProvider, stripeConnectAdapter } from "../../src/server/ministry-payments/provider";
import { normalizeConnectEvent, validConnectSignature } from "../../src/server/ministry-payments/webhook";
import { POST } from "../../src/app/api/payments/stripe/connect-webhook/route";
import { GET as readLedger } from "../../src/app/api/workspaces/[tenantId]/payments/ledger/route";
import { changePaymentAccount, donationManagementLink, startMinistryCheckout } from "../../src/server/ministry-payments/service";

afterEach(() => vi.unstubAllEnvs());

it("returns a neutral 404 for an anonymous finance read without opening a DB connection", async () => {
  vi.stubEnv("HARVEST_SYNTHETIC_MINISTRY_PAYMENTS", "1");
  const response = await readLedger(new Request("https://app.example.invalid"), {
    params: Promise.resolve({ tenantId: "0c341737-eea5-421c-af34-0b325c7eab2b" }),
  });
  expect(response.status).toBe(404);
});


it("uses the plan commercial fee table (8/4/2/0%), keeps donations at 0, and rounds down", () => {
  for (const plan of ["free", "starter", "pro", "organization"] as const) {
    expect(ministryApplicationFee("donation", 10_001n, plan)).toBe(0n);
  }
  expect(ministryApplicationFee("sale", 10_001n)).toBe(800n);
  expect(ministryApplicationFee("sale", 10_001n, "free")).toBe(800n);
  expect(ministryApplicationFee("sale", 10_001n, "starter")).toBe(400n);
  expect(ministryApplicationFee("sale", 10_001n, "pro")).toBe(200n);
  expect(ministryApplicationFee("sale", 10_001n, "organization")).toBe(0n);
  expect(ministryApplicationFee("sale", 12n, "free")).toBe(0n);
  expect(ministryApplicationFee("sale", 13n, "free")).toBe(1n);
  expect(paymentPolicy).toEqual({ donorCoversFee: false, giftAid: false, paymentCountries: [], feeRounding: "down", refundRequests: false, breachLogAccess: false });
});

it("maps invoice.payment_failed, charge.failed, and charge.refunded without faking success", () => {
  const base = { id: "evt_1", account: "acct_123", created: 1700000000 };
  expect(normalizeConnectEvent({
    ...base, type: "invoice.payment_failed",
    data: { object: { id: "in_1", payment_intent: "pi_1", amount_due: 4900, currency: "usd" } },
  })).toMatchObject({ kind: "payment_failed", payment: "pi_1", objectId: "in_1", amount: 4900, currency: "USD" });
  expect(normalizeConnectEvent({
    ...base, type: "charge.failed",
    data: { object: { id: "ch_1", payment_intent: "pi_2", amount: 1900, currency: "usd" } },
  })).toMatchObject({ kind: "charge_failed", payment: "pi_2", objectId: "ch_1", amount: 1900, currency: "USD" });
  expect(normalizeConnectEvent({
    ...base, type: "charge.refunded",
    data: { object: { id: "ch_2", payment_intent: "pi_3", amount: 5000, amount_refunded: 2500, currency: "usd" } },
  })).toMatchObject({ kind: "refund", payment: "pi_3", objectId: "ch_2", amount: 2500, currency: "USD" });
  expect(normalizeConnectEvent({
    ...base, type: "charge.refunded",
    data: { object: { id: "ch_3", payment_intent: "pi_4", amount: 5000, amount_refunded: 0, currency: "usd" } },
  })).toMatchObject({ kind: "ignored" });
});

it("rejects missing, tampered and stale signatures before processing", () => {
  const secret = "local-connect-signing-secret", timestamp = 5000;
  const body = Buffer.from('{"id":"evt_synthetic"}');
  const digest = createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest("hex");
  const header = `t=${timestamp},v1=${digest}`;
  expect(validConnectSignature(body, header, secret, timestamp + 300)).toBe(true);
  expect(validConnectSignature(body, header, secret, timestamp + 301)).toBe(false);
  expect(validConnectSignature(body, null, secret, timestamp)).toBe(false);
  expect(validConnectSignature(Buffer.from("{}"), header, secret, timestamp)).toBe(false);
  expect(validConnectSignature(body, `t=0,${header}`, secret, timestamp)).toBe(false);
});

it("keeps the Connect adapter and endpoint offline and SaaS billing separate", async () => {
  expect(CONNECT_LIVE_ENABLED).toBe(false);
  expect(selectMinistryPaymentProvider()).toBe(fakePaymentProvider);
  expect(CONNECT_WEBHOOK_SECRET).toBe("STRIPE_CONNECT_WEBHOOK_SECRET");
  expect(stripeConnectAdapter.identity).toBe("stripe_connect");
  await expect(stripeConnectAdapter.accountStatus("acct_fake")).rejects.toThrow("MINISTRY_PAYMENTS_DISABLED");
  expect((await POST(new Request("https://app.example.invalid", { method: "POST", body: "{}" }))).status).toBe(404);
  const saas = await readFile("src/server/payments.ts", "utf8");
  expect(saas).not.toMatch(/ministry-payments|stripe_connect|STRIPE_CONNECT_WEBHOOK_SECRET/i);
  const service = await readFile("src/server/ministry-payments/service.ts", "utf8");
  const webhook = await readFile("src/server/ministry-payments/webhook.ts", "utf8");
  expect(service + webhook).not.toMatch(/dodo|from [^\n]+\/payments["']/i);
  expect(service).not.toMatch(/fakePaymentProvider\./);
});

it("refuses fake provider calls in service.ts outside synthetic environments", async () => {
  const db = {} as Parameters<typeof changePaymentAccount>[0];
  const tenant = "0c341737-eea5-421c-af34-0b325c7eab2b";

  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("HARVEST_SYNTHETIC_MINISTRY_PAYMENTS", "1");
  expect(() => changePaymentAccount(db, "actor", tenant, {}, fakePaymentProvider)).toThrow(expect.objectContaining({ status: 404 }));
  await expect(startMinistryCheckout(db, "actor", tenant, {}, fakePaymentProvider)).rejects.toMatchObject({ status: 404 });
  expect(() => donationManagementLink(db, "actor", tenant, {}, fakePaymentProvider)).toThrow(expect.objectContaining({ status: 404 }));

  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("HARVEST_SYNTHETIC_MINISTRY_PAYMENTS", "0");
  expect(() => changePaymentAccount(db, "actor", tenant, {}, fakePaymentProvider)).toThrow(expect.objectContaining({ status: 404 }));
  await expect(startMinistryCheckout(db, "actor", tenant, {}, fakePaymentProvider)).rejects.toMatchObject({ status: 404 });
  expect(() => donationManagementLink(db, "actor", tenant, {}, fakePaymentProvider)).toThrow(expect.objectContaining({ status: 404 }));
});
