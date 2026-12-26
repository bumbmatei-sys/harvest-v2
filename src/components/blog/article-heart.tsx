"use client";
import Link from "next/link";
import { useState } from "react";
import { Heart } from "lucide-react";
import { useTranslations } from "next-intl";
import { ResponsivePanel } from "@/components/responsive-panel";
import { Button } from "@/components/ui/button";
import { useRequest } from "@/hooks/use-request";
import { cn } from "@/lib/utils";

/** The heart under an article: the count, filled when it is the reader's. Signed out, a tap asks to sign in. No comments. */
export function ArticleHeart({ path, initial, signedIn, signInHref }: { /** The heart's own address. */ path: string; initial: { count: number; mine: boolean }; signedIn: boolean; signInHref: string }) {
  const t = useTranslations("Blog.public"), request = useRequest();
  const [hearts, setHearts] = useState(initial), [busy, setBusy] = useState(false), [asking, setAsking] = useState(false), [failed, setFailed] = useState(false);
  async function tap() {
    if (!signedIn) { setAsking(true); return; }
    setBusy(true); setFailed(false);
    const result = await request<{ count: number; mine: boolean }>(path, { method: hearts.mine ? "DELETE" : "PUT" });
    setBusy(false);
    if (result.ok) setHearts(result.data); else setFailed(true);
  }
  return <div data-blog-heart="">
    <Button type="button" variant="secondary" aria-pressed={hearts.mine} aria-label={t(hearts.mine ? "unheart" : "heart", { count: hearts.count })} disabled={busy} onClick={() => void tap()}
      className={cn("h-12 rounded-full px-5 text-base font-semibold shadow-soft", hearts.mine ? "bg-primary/10 text-primary hover:bg-primary/15" : "bg-card text-foreground")}>
      <Heart aria-hidden="true" className={cn("size-5", hearts.mine && "fill-current")} />{hearts.count > 0 && hearts.count}</Button>
    {failed && <p role="alert" className="mt-2 text-sm text-destructive">{t("heartFailed")}</p>}
    <ResponsivePanel fit open={asking} onOpenChange={setAsking} title={t("signInTitle")} name="data-blog-signin">
      <p className="pb-4 text-center text-sm text-muted-foreground">{t("signInBody")}</p>
      <Button asChild className="h-12 w-full rounded-full"><Link href={signInHref} prefetch={false}>{t("signIn")}</Link></Button>
      <Button type="button" variant="secondary" className="mt-2 h-12 w-full rounded-full" onClick={() => setAsking(false)}>{t("notNow")}</Button>
    </ResponsivePanel>
  </div>;
}
