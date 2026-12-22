"use client";
import { useHydrated } from "@/hooks/use-hydrated";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { cn } from "@/lib/utils";

/**
 * Finance's entry: the unified phone shows the navigation reference's Finance screen (balance, income, expenses, transactions); wider screens keep the
 * project ledger. Both come from the server; only one is mounted once the screen size is known.
 */
export function PhoneFinance({ phone, wide }: { phone: React.ReactNode; wide: React.ReactNode }) {
  const hydrated = useHydrated(), unified = useUnifiedPhone();
  if (unified) return phone;
  return <div className={cn(!hydrated && "max-lg:hidden")}>{wide}</div>;
}
