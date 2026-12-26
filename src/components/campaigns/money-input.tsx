"use client";
import { useState } from "react";
import { useLocale } from "next-intl";
import { Input } from "@/components/ui/input";
import { parseMoney, currencyDigits } from "@/lib/campaign-wizard-form";

/**
 * An amount field that reads with thousands grouping ("25,000") while it is not being typed in, and as the plain number typed while it is. What is
 * stored and saved is always the typed text.
 */
export function MoneyInput({ value, currency, onFocus, onBlur, ...props }: Omit<React.ComponentProps<typeof Input>, "value" | "type"> & { value: string; currency: string }) {
  const locale = useLocale(), [typing, setTyping] = useState(false);
  const parsed = parseMoney(value, currency);
  // Grouped only where the language writes the decimal point as typed here, so a grouped figure is never mistaken for another.
  const grouped = !typing && parsed.ok && parsed.minor !== null && new Intl.NumberFormat(locale).format(1.5) === "1.5";
  return <Input {...props} inputMode="decimal" autoComplete="off" value={grouped ? new Intl.NumberFormat(locale, { maximumFractionDigits: currencyDigits(currency) }).format(parsed.minor! / 10 ** currencyDigits(currency)) : value}
    onFocus={(event) => { setTyping(true); onFocus?.(event); }} onBlur={(event) => { setTyping(false); onBlur?.(event); }} />;
}
