import { describe, expect, it } from "vitest";
import { mappedPayments, paymentFingerprint, statementCandidates, statementMapping, type StatementPayment } from "@/server/giving-statement-csv";
import { workFingerprint } from "@/server/jobs/primitives";
import { normalizeName } from "@/lib/crm-input";

const tenantId = "11111111-1111-4111-8111-111111111111";
const mapping = statementMapping.parse({
  date: 0,
  amount: 1,
  currency: 2,
  reference: 3,
  counterpartyName: 4,
});

function legacyV1Fingerprint(tenant: string, value: StatementPayment) {
  return workFingerprint("giving.statement.row.v1", {
    ...value,
    tenantId: tenant,
    reference: value.reference?.normalize("NFC") ?? null,
    counterpartyName: value.counterpartyName ? normalizeName(value.counterpartyName.normalize("NFC")) : null,
  });
}

describe("giving statement CSV fingerprinting (Bug 51-A)", () => {
  it("preserves the exact legacy v1 hash for the first occurrence", () => {
    const payment: StatementPayment = {
      giftDate: "2026-12-28",
      amountCents: "5000",
      currency: "EUR",
      reference: "TITHE-001",
      counterpartyName: "Ion  Popescu",
    };

    const expected = legacyV1Fingerprint(tenantId, payment);
    expect(paymentFingerprint(tenantId, payment)).toBe(expected);
    expect(paymentFingerprint(tenantId, payment, 0)).toBe(expected);
    expect(statementCandidates(tenantId, [payment])[0]?.fingerprint).toBe(expected);
  });

  it("produces distinct fingerprints for two identical-looking transactions in one statement", () => {
    const rows = [
      ["2026-12-28", "25.00", "USD", "", "Ana Maria"],
      ["2026-12-28", "25.00", "USD", "", "Ana Maria"],
    ];

    const { payments, dropped } = mappedPayments(rows, mapping);
    expect(dropped).toBe(0);
    expect(payments).toHaveLength(2);

    const candidates = statementCandidates(tenantId, payments);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]!.fingerprint).toBe(legacyV1Fingerprint(tenantId, payments[0]!));
    expect(candidates[1]!.fingerprint).not.toBe(candidates[0]!.fingerprint);
    expect(candidates[1]!.fingerprint).toBe(paymentFingerprint(tenantId, payments[1]!, 1));
    expect(new Set(candidates.map((row) => row.fingerprint)).size).toBe(2);
  });

  it("produces identical fingerprints in the same order when re-importing the same CSV", () => {
    const rows = [
      ["2026-12-28", "25.00", "USD", "REF-A", "Ana Maria"],
      ["2026-12-28", "10.00", "USD", "REF-B", "Mihai Dan"],
      ["2026-12-28", "25.00", "USD", "REF-A", "Ana Maria"],
      ["2026-12-28", "25.00", "USD", "REF-A", "ana  maria"],
    ];

    const firstPayments = mappedPayments(rows, mapping).payments;
    const first = statementCandidates(tenantId, firstPayments);
    const second = statementCandidates(tenantId, mappedPayments(rows, mapping).payments);

    expect(second.map((row) => row.fingerprint)).toEqual(first.map((row) => row.fingerprint));
    expect(new Set(first.map((row) => row.fingerprint)).size).toBe(4);
    expect(first[0]!.fingerprint).toBe(legacyV1Fingerprint(tenantId, firstPayments[0]!));
    expect(first[1]!.fingerprint).toBe(legacyV1Fingerprint(tenantId, firstPayments[1]!));
  });
});
