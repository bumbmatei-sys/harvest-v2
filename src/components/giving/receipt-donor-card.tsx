/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/orders/[id]/customer-details-card.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import { CopyIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ReceiptDonorCardProps {
  donor: {
    name: string | null;
    numbers: { label: string; value: string }[];
  };
}

function CopyButton({ value }: { value: string }) {
  const t = useTranslations("ManualGiving");
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="max-lg:size-11 print:hidden"
      onClick={() => {
        void navigator.clipboard?.writeText(value);
        notify.success(t("receipt.copied", { value }));
      }}>
      <span className="sr-only">{t("receipt.copy", { value })}</span>
      <CopyIcon />
    </Button>
  );
}

/** The donor block of a receipt or statement: the donor's name (or Not named) and each document number with a copy button. */
export function ReceiptDonorCard({ donor }: ReceiptDonorCardProps) {
  const t = useTranslations("ManualGiving");
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle><h2>{t("receipt.donor")}</h2></CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-sm">{t("receipt.donor")}</span>
          <span className="font-medium" data-receipt-donor="">{donor.name ?? t("receipt.notNamed")}</span>
        </div>
        {donor.numbers.map((number) => (
          <div key={number.value} className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground text-sm">{number.label}</span>
            <span className="flex min-w-0 items-center gap-1">
              <span className="truncate text-sm font-medium" data-receipt-number="">{number.value}</span>
              <CopyButton value={number.value} />
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
