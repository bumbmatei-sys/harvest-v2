import { z } from "zod";
import { message } from "../i18n/messages";
import { CSV_MAX_BYTES } from "../lib/csv";
import { normalizeName } from "../lib/crm-input";
import { MAX_CENTS, fundraisingCurrencies } from "../lib/fundraising";
import { AccessError } from "./permissions";
import { workFingerprint } from "./jobs/primitives";

const column = z.number().int().min(0).max(99);
const columns = ["date", "amount", "currency", "reference", "counterpartyName"] as const;
export const statementMapping = z.object({
  date: column, amount: column, currency: column, reference: column, counterpartyName: column,
  dateFormat: z.enum(["iso", "dmy", "mdy"]).default("iso"),
  decimalSeparator: z.enum(["auto", ".", ","]).default("auto"),
}).strict().refine((mapping) => new Set(columns.map((key) => mapping[key])).size === columns.length);
export type StatementMapping = z.output<typeof statementMapping>;

const dateInput = z.iso.date().refine((date) => date >= "1900-01-01");
const currencyInput = z.enum(fundraisingCurrencies);
export type StatementPayment = { giftDate: string; amountCents: string; currency: string; reference: string | null; counterpartyName: string | null };

export const statementLayout = (headers: string[]) => workFingerprint("giving.statement.layout", { headers: headers.map(normalizeName) });

export function paymentFingerprint(tenantId: string, value: StatementPayment, occurrence = 0) {
  const base = workFingerprint("giving.statement.row.v1", {
    ...value, tenantId, reference: value.reference?.normalize("NFC") ?? null,
    counterpartyName: value.counterpartyName ? normalizeName(value.counterpartyName.normalize("NFC")) : null,
  });
  return occurrence === 0 ? base : workFingerprint("giving.statement.row.v2", { base, occurrence });
}

/** Assign deterministic within-statement occurrence indices so distinct identical-looking rows do not collapse. */
export function statementCandidates(tenantId: string, payments: StatementPayment[]) {
  const seen = new Map<string, number>();
  return payments.map((row) => {
    const base = paymentFingerprint(tenantId, row);
    const occurrence = seen.get(base) ?? 0;
    seen.set(base, occurrence + 1);
    return { ...row, fingerprint: occurrence === 0 ? base : workFingerprint("giving.statement.row.v2", { base, occurrence }) };
  });
}

function signedCents(text: string, decimalSeparator: StatementMapping["decimalSeparator"]) {
  const wrappedNegative = /^\([^()]+\)$/.test(text);
  const amount = wrappedNegative ? `-${text.slice(1, -1).trim()}` : text.replace(/^−/u, "-");
  const dot = /^([+-]?)(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/;
  const comma = /^([+-]?)(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/;
  if (amount.startsWith("-") && (dot.test(amount) || comma.test(amount))) return 0n;
  // Auto mode accepts grouping when a decimal marker also removes the ambiguity (1,200.00 or 1.200,00).
  const match = decimalSeparator === "." ? dot.exec(amount) : decimalSeparator === "," ? comma.exec(amount)
    : /^([+-]?)(\d+)(?:[.,](\d{1,2}))?$/.exec(amount)
      ?? (amount.includes(",") && amount.includes(".") ? dot.exec(amount) ?? comma.exec(amount) : null);
  if (!match) return null;
  const [, sign, whole, cents = ""] = match;
  const absolute = BigInt(whole.replace(/[.,]/g, "")) * 100n + BigInt(cents.padEnd(2, "0"));
  return sign === "-" ? -absolute : absolute;
}

function paymentDate(value: string, format: StatementMapping["dateFormat"]) {
  if (format === "iso") return dateInput.safeParse(value);
  const parts = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/.exec(value);
  if (!parts) return dateInput.safeParse("");
  const [, first, , second, year] = parts;
  const [day, month] = format === "dmy" ? [first, second] : [second, first];
  return dateInput.safeParse(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`);
}

export function mappedPayments(rows: string[][], mapping: StatementMapping) {
  const payments: StatementPayment[] = [];
  let dropped = 0;
  for (const [index, raw] of rows.entries()) {
    const invalid = (field: typeof columns[number]) => new AccessError(400, message("Errors.checkTheSuppliedDetails"), { row: index + 1, field });
    const amount = signedCents(raw[mapping.amount].trim(), mapping.decimalSeparator);
    if (amount === null || amount > MAX_CENTS) throw invalid("amount");
    if (amount <= 0n) { dropped++; continue; }
    const giftDate = paymentDate(raw[mapping.date].trim(), mapping.dateFormat);
    const currency = currencyInput.safeParse(raw[mapping.currency].trim().toUpperCase());
    if (!giftDate.success) throw invalid("date");
    if (!currency.success) throw invalid("currency");
    payments.push({ giftDate: giftDate.data, amountCents: amount.toString(), currency: currency.data,
      reference: raw[mapping.reference].trim() || null, counterpartyName: raw[mapping.counterpartyName].trim() || null });
  }
  return { payments, dropped };
}

/** Read a bounded multipart upload into memory. Neither the file nor its name is sent to storage or a scanner service. */
export async function readStatementUpload(request: Request) {
  const contentType = request.headers.get("content-type");
  const unreadable = () => new AccessError(400, message("Errors.theFileIsNotValidCsv"));
  if (!contentType?.toLowerCase().startsWith("multipart/form-data;") || !request.body) throw unreadable();
  const limit = CSV_MAX_BYTES + 16 * 1024;
  const tooLarge = () => new AccessError(413, message("Errors.theFileIsLargerThan5Mb"));
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge();
  const chunks: BlobPart[] = [];
  const reader = request.body.getReader();
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) { await reader.cancel(); throw tooLarge(); }
      chunks.push(new Uint8Array(value));
    }
  } finally { reader.releaseLock(); }
  const form = await new Response(new Blob(chunks), { headers: { "content-type": contentType } }).formData().catch(() => { throw unreadable(); });
  const file = form.get("file");
  if (!(file instanceof File) || form.getAll("file").length !== 1) throw unreadable();
  if (file.size > CSV_MAX_BYTES) throw tooLarge();
  const action = z.enum(["inspect", "import"]).parse(form.get("action"));
  const mapping = z.string().max(4096).nullable().parse(form.get("mapping"));
  const csv = await file.arrayBuffer().then((bytes) => new TextDecoder("utf-8", { fatal: true }).decode(bytes)).catch(() => { throw unreadable(); });
  return { action, mapping: mapping === null ? undefined : statementMapping.parse(JSON.parse(mapping)), csv };
}
