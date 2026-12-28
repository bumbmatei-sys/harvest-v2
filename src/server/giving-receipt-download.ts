import { downloadDisposition } from "../lib/download-filename";
import type { giftReceipt, yearlyGivingStatement } from "./giving-receipts";
import type { GivingEntry } from "./giving-history";
import type { YearRefund } from "../lib/giving-year";
import { printableTextPdf } from "./pdf";

type GiftReceipt = Awaited<ReturnType<typeof giftReceipt>>;
type Statement = Awaited<ReturnType<typeof yearlyGivingStatement>>;

function header(document: GiftReceipt | Statement) {
  const { address, name } = document.ministry;
  return [name, ...(address ? [address.address1, address.address2, [address.city, address.region, address.postalCode].filter(Boolean).join(" "), address.country]
    .filter((line): line is string => Boolean(line)) : []), ""];
}

function formatCents(amount: string) {
  const cents = BigInt(amount);
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}

const longDay = (date: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const refundLines = (currency: string, refunds: YearRefund[], later: YearRefund[]) => [
  ...refunds.map((refund) => `Refunded: ${currency} ${formatCents(refund.amountCents)} (gift from ${longDay(refund.giftDate)})`),
  ...later.map((refund) => `Refunded later: ${currency} ${formatCents(refund.amountCents)} on ${longDay(refund.refundedOn)} (gift from ${longDay(refund.giftDate)})`),
];

function giftLine(entry: GivingEntry) {
  const status = entry.kind === "reversal" ? (entry.reason === "refunded" ? "Refund" : "Reversal")
    : entry.reversed ? "Gift (reversed)" : "Gift";
  return `${entry.date}  ${status}  ${entry.currency} ${formatCents(entry.amountCents)}${entry.fundName ? `  ${entry.fundName}` : ""}`;
}

export async function givingPdf(document: GiftReceipt | Statement) {
  const lines = header(document);
  let name: string;
  if ("gift" in document) {
    name = `gift-receipt-${document.number}`;
    lines.push(`Gift receipt #${document.number}`, document.donorName ?? "", "", giftLine(document.gift));
    if (document.gift.methodLabel) lines.push(document.gift.methodLabel);
    if (document.gift.reference) lines.push(`Reference ${document.gift.reference}`);
  } else {
    name = `giving-statement-${document.year}`;
    lines.push(`Giving statement for ${document.year}`, document.donorName, "");
    for (const statement of document.statements) {
      lines.push(`Statement #${statement.number} (${statement.currency})`, ...statement.entries.map(giftLine),
        `Total  ${statement.currency} ${formatCents(statement.amountCents)}`, ...refundLines(statement.currency, statement.refunds, statement.refundedLater), "");
    }
  }
  lines.push("", document.message, document.footer);
  return new Response(new Uint8Array(await printableTextPdf(lines)), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": downloadDisposition(`${name}.pdf`), "Cache-Control": "private, no-store",
  } });
}
