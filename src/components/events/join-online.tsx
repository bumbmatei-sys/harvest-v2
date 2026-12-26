/* Harvest composition: the shared button over the server's answer. The link is asked for by the signed-in person and is never part of a page's source. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { request } from "@/hooks/use-request";

type Link = { url: string | null; opensAt: string } | null;

/** "Join online" for someone who is Going: the button once the link is open, the time it opens before that, nothing when there is no link for them. */
export function JoinOnline({ address }: { address: string }) {
  const t = useTranslations("PublicEvent"), format = useFormatter(), [link, setLink] = useState<Link>(null);
  useEffect(() => {
    let live = true;
    void request<{ link: Link }>(address, { method: "GET" }).then((result) => { if (live && result.ok) setLink(result.data.link); });
    return () => { live = false; };
  }, [address]);
  if (!link) return null;
  if (!link.url) return <p className="text-center text-sm text-muted-foreground" suppressHydrationWarning>{t("joinAt", { time: format.dateTime(new Date(link.opensAt), { weekday: "short", hour: "numeric", minute: "2-digit", timeZoneName: "short" }) })}</p>;
  return <Button asChild data-round="" className="min-h-12 w-full rounded-full font-semibold" data-join-online=""><a href={link.url} target="_blank" rel="noopener noreferrer"><Video aria-hidden="true" />{t("join")}</a></Button>;
}
