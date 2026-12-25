/** Harvest-owned composition of shared pieces (drawing "Product page"): the one button that gets a free product and opens it in Harvest's reader. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";

/** The address that opens the reader on arrival. */
export const readParam = "read";

export function GetProduct({ slug, signedIn, signInHref }: { slug: string; signedIn: boolean; signInHref: string }) {
  const t = useTranslations("ProductPage"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  if (!signedIn) return <Button asChild className="min-h-13 w-full rounded-full text-base"><Link href={signInHref}>{t("signIn")}</Link></Button>;
  async function get() {
    setBusy(true); setError("");
    const result = await request<{ enrolled: true }>(`/api/catalog/${slug}/enrolment`, { method: "POST" });
    if (!result.ok) { setBusy(false); setError(result.error); return; }
    router.replace(`${window.location.pathname}?${readParam}=1`, { scroll: false });
    router.refresh();
  }
  return <div className="space-y-2">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <Button type="button" className="min-h-13 w-full rounded-full text-base" disabled={busy} onClick={() => void get()}>{busy && <Spinner decorative size="sm" />}{t("get")}</Button>
  </div>;
}
