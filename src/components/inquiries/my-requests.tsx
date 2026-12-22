"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { MyInquiries } from "@/lib/inquiries";
import { notify } from "@/lib/toast";

/** What the person asked churches, with each answer. Withdrawing removes the words and the address at once. Nothing is drawn until there is one. */
export function MyRequests({ names }: { /** Church names by id, for the churches the page already lists. */ names: Record<string, string> }) {
  const t = useTranslations("Requests"), shared = useTranslations("Inquiries");
  const [items, setItems] = useState<MyInquiries["sent"]>([]);
  const load = useCallback(async () => {
    const response = await fetch("/api/account/inquiries", { cache: "no-store" }).catch(() => null);
    if (response?.ok) setItems((await response.json() as MyInquiries).sent);
  }, []);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  async function withdraw(id: string) {
    const response = await fetch(`/api/account/inquiries/${id}`, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) notify.error(shared("failed"));
    await load();
  }
  if (!items.length) return null;
  return <section className="mx-auto mb-6 w-full max-w-5xl space-y-3" aria-label={t("mine")} data-my-requests="">
    <h2 className="px-1 text-sm font-medium text-muted-foreground">{t("mine")}</h2>
    {items.map((item) => <Card key={item.id} className="gap-2 px-4 py-4" data-request="">
      <div className="flex items-center gap-2"><h3 className="min-w-0 flex-1 truncate font-medium">{names[item.ministryId] ?? t("aChurch")}</h3><Badge variant="secondary">{shared(`statuses.${item.status}`)}</Badge></div>
      <p className="text-sm whitespace-pre-line break-words">{item.message}</p>
      {item.reply && <p className="rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-line break-words">{item.reply}</p>}
      <Button type="button" variant="outline" className="min-h-11 sm:self-end" onClick={() => void withdraw(item.id)}>{shared("withdraw")}</Button>
    </Card>)}
  </section>;
}
