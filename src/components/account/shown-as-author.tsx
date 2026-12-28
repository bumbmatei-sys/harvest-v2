/** Harvest-owned: where a person sees, and takes back, their yes to being shown as an author. No kit code; installed shadcn Button. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useRequest } from "@/hooks/use-request";
import type { MyAuthorChoice } from "@/server/authors";
import { useServerRows } from "@/hooks/use-server-rows";

/** One row per ministry and kind (courses and products, or articles) where the person is shown; nothing at all when there is none. */
export function ShownAsAuthor({ initial }: { /** Null when the list could not be read with the page. */ initial: MyAuthorChoice[] | null }) {
  const t = useTranslations("Catalog.author"), request = useRequest();
  const [rows, setRows] = useServerRows(initial), [busy, setBusy] = useState(""), [error, setError] = useState("");
  async function stop({ tenantId, kind }: MyAuthorChoice) {
    setBusy(`${tenantId}:${kind}`); setError("");
    const result = await request<MyAuthorChoice[]>("/api/account/authors", { method: "PUT", body: { tenantId, kind } });
    if (result.ok) setRows(result.data); else setError(result.error);
    setBusy("");
  }
  async function retry() {
    setBusy("retry");
    const result = await request<MyAuthorChoice[]>("/api/account/authors", { method: "GET" });
    if (result.ok) setRows(result.data);
    setBusy("");
  }
  if (rows === null) return <Alert variant="destructive" role="alert" className="max-w-xl" data-shown-as-author-failed=""><AlertDescription className="flex flex-wrap items-center gap-3">{t("loadFailed")}
    <Button type="button" variant="outline" className="min-h-11" disabled={busy !== ""} onClick={() => void retry()}>{t("retry")}</Button></AlertDescription></Alert>;
  if (rows.length === 0) return null;
  return <section aria-labelledby="shown-as-author" className="max-w-xl space-y-2" data-shown-as-author="">
    <h2 id="shown-as-author" className="text-base font-semibold">{t("mine")}</h2>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <ul className="overflow-hidden rounded-xl border bg-card">{rows.map((row) => <li key={`${row.tenantId}:${row.kind}`} className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 last:border-b-0">
      <span className="min-w-0 flex-1"><span className="block truncate text-sm">{row.ministry}</span>
        <span className="block truncate text-xs text-muted-foreground">{t(row.kind === "articles" ? "onArticles" : "onCatalog")}</span></span>
      <Button type="button" variant="outline" className="min-h-11" disabled={busy !== ""} aria-label={t(row.kind === "articles" ? "stopArticles" : "stopNamed", { ministry: row.ministry })} onClick={() => void stop(row)}>{t("stop")}</Button>
    </li>)}</ul>
  </section>;
}
