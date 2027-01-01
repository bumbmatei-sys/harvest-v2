/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/[id]/submit-review-form.tsx. Harvest changes: docs/ui-sources.md. */
"use client";

import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import { ChevronRightIcon, CirclePlusIcon, PencilIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { landingLimits } from "@/lib/catalog-landing";
import { StarRating } from "./star-rating";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import React from "react";

/**
 * Write or edit the caller's one review (1 to 5 stars, up to 1,000 characters) in the kit's review dialog, full screen on phones. Shown only to someone who has
 * the item; the server checks that again. Signed out, a sign-in link that returns here. No name or email fields: the review is the signed-in person's.
 */
export function ReviewForm({ slug, initial, signInHref, row, sheet }: { slug: string; initial: { rating: number; body: string; hidden: boolean } | null; signInHref: string | null; /** One row of a card (the product page before anyone has reviewed). */ row?: boolean; /** The product page: the shared drawer on a phone, a centred dialog on a computer. */ sheet?: boolean }) {
  const t = useTranslations("CatalogLanding.reviews"), common = useTranslations("ComponentsAppShell"), request = useRequest(), router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [rating, setRating] = React.useState(initial?.rating ?? 0), [body, setBody] = React.useState(initial?.body ?? "");
  const [busy, setBusy] = React.useState(false), [status, setStatus] = React.useState<"" | "failed" | "notEligible">("");
  if (signInHref) return <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href={signInHref}>{t("signIn")}</Link></Button>;
  async function save() {
    setBusy(true); setStatus("");
    const result = await request<{ saved: true }>(`/api/catalog/${slug}/review`, { method: "PUT", body: { rating, body } });
    setBusy(false);
    // Said in the shared toast: the first review moves this form to another place on the page, so a line kept here went away with the refresh.
    if (result.ok) { setOpen(false); notify.success(t("saved")); router.refresh(); }
    else setStatus(result.details?.reason === "not_eligible" ? "notEligible" : "failed");
  }

  const trigger = (
        row ? <button type="button" data-review-row="" className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-card px-3 py-2.5 text-start shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--hv-tile-violet)] text-[var(--hv-tile-fg)]"><PencilIcon className="size-4" /></span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{t(initial ? "edit" : "write")}</span><span className="block text-xs text-muted-foreground">{t("helps")}</span></span>
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button> : <Button variant="outline" className="min-h-11 rounded-full">
          {initial ? <PencilIcon aria-hidden="true" /> : <CirclePlusIcon aria-hidden="true" />} {t(initial ? "edit" : "write")}
        </Button>
  );
  const form = (
        <form className={sheet ? "grid gap-6 pt-1" : "mt-4 grid gap-6"} data-slot="review-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          {initial?.hidden && <Alert><AlertDescription>{t("hiddenNote")}</AlertDescription></Alert>}
          <div className="flex gap-2">
            <StarRating rating={rating} onRatingChangeAction={setRating} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="review-body">{t("body")}</Label>
            <Textarea id="review-body" rows={4} maxLength={landingLimits.review} value={body} onChange={(event) => setBody(event.target.value)} />
          </div>
          {(status === "failed" || status === "notEligible") && <Alert variant="destructive" role="alert"><AlertDescription>{t(status === "failed" ? "failed" : "notEligible")}</AlertDescription></Alert>}
          <Button type="submit" className="min-h-11 w-full" disabled={busy || rating < 1}>{busy && <Spinner decorative size="sm" />}{t("save")}</Button>
        </form>
  );
  const change = (next: boolean) => { setOpen(next); if (next) setStatus(""); };

  return (
    <div className="space-y-2">
    {sheet ? <PhoneSheet open={open} onOpenChange={change}>
      <PhoneSheetTrigger asChild>{trigger}</PhoneSheetTrigger>
      <PhoneSheetContent title={t(initial ? "edit" : "write")} closeLabel={common("phoneBack")} className="overflow-y-auto">{form}</PhoneSheetContent>
    </PhoneSheet> : <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="w-full sm:max-w-md max-sm:h-dvh max-sm:max-h-none max-sm:max-w-none max-sm:content-start max-sm:rounded-none max-sm:border-0">
        <DialogHeader>
          <DialogTitle>{t(initial ? "edit" : "write")}</DialogTitle>
        </DialogHeader>
        {form}
      </DialogContent>
    </Dialog>}
    </div>
  );
}
