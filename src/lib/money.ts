// The one money formatter for display: catalogue, landing pages, cards, giving and fundraising call it so every currency reads the same everywhere.

/**
 * An amount in major units in the given locale ("$29", "€12.50"). Options are Intl.NumberFormat's (fraction digits); the style is always currency.
 * The Romanian leu is written the Romanian way in every locale, amount first and "lei" after ("49 lei", "12.50 lei", "12,50 lei" in ro): CLDR's own
 * English pattern is "RON 49", which ministries in Romania do not use. The locale still decides the digits, separators and sign.
 */
export function formatCurrency(amount: number, currency: string, locale = "en", options: Omit<Intl.NumberFormatOptions, "style" | "currency"> = {}): string {
  const format = new Intl.NumberFormat(locale, { ...options, style: "currency", currency, currencyDisplay: currency === "RON" ? "code" : options.currencyDisplay });
  if (currency !== "RON") return format.format(amount);
  const number = format.formatToParts(amount).filter((part) => part.type !== "currency" && !(part.type === "literal" && !part.value.trim()))
    .map((part) => part.value).join("");
  return `${number} lei`;
}

/** Integer minor units (cents, bani) to display text; two-decimal currencies only, as everywhere money is stored. */
export function formatMinor(minor: number, currency: string, locale = "en", options: Omit<Intl.NumberFormatOptions, "style" | "currency"> = {}): string {
  return formatCurrency(minor / 100, currency, locale, options);
}
