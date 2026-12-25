/** The writer's own yes to being named on articles, asked where the article is published. No kit code; installed shadcn Switch and Label. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import type { ArticleByline as Byline } from "@/server/authors";

export function ArticleByline({ tenantId, postId }: { tenantId: string; postId: string }) {
  const t = useTranslations("Blog"), request = useRequest(), api = `/api/workspaces/${tenantId}/blog/posts/${postId}/author`;
  const [data, setData] = useState<Byline | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void request<Byline>(api, { method: "GET" }).then((result) => { if (live && result.ok) setData(result.data); });
    return () => { live = false; };
  }, [api, request]);
  if (!data?.mine) return null;
  return <Label htmlFor="blog-byline" className="flex min-h-11 w-fit items-center gap-3 font-normal" data-blog-byline-choice>
    <Switch id="blog-byline" checked={data.shown} disabled={busy} onCheckedChange={(shown) => {
      setBusy(true);
      void request<Byline>(api, { method: "PUT", body: { shown } }).then((result) => { if (result.ok) setData(result.data); else notify.error(result.error); setBusy(false); });
    }} />{t("byline")}</Label>;
}
