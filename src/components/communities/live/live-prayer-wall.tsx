"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { HeartHandshake, RefreshCw } from "lucide-react";
import { useCrmRequest } from "@/components/crm/request";
import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia } from "@/components/ui/item";

type WallItem = { id: string; body: string };

/**
 * The member prayer wall (L4): requests the host team published with the author's opt-in, read from the member wall route while the stream is open.
 * Each request is a shared Item row (the list pattern of the course resources); no author is shown and the member read never carries an author id.
 * Read when the tab opens or on Refresh, never on a timer.
 */
export function LivePrayerWall({ slug, eventId }: { slug: string; eventId: string }) {
  const t = useTranslations("CommunityLive.wall"), request = useCrmRequest();
  const base = `/api/communities/${slug}/live/${eventId}/prayer`;
  const [items, setItems] = useState<WallItem[] | null>(null), [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  const read = useCallback((after: string | null) => request<{ requests: WallItem[]; nextCursor: string | null }>(`${base}${after ? `?after=${after}` : ""}`, { method: "GET" }), [base, request]);
  const apply = useCallback((after: string | null, result: Awaited<ReturnType<typeof read>>) => {
    if (!result.ok) { setState("error"); return; }
    const page = result.data.requests.map(({ id, body }) => ({ id, body }));
    setItems((current) => after && current ? [...current, ...page] : page);
    setNext(result.data.nextCursor); setState("ready");
  }, []);
  const load = (after: string | null) => { setState("loading"); void read(after).then((result) => apply(after, result)); };
  useEffect(() => {
    let active = true;
    void read(null).then((result) => { if (active) apply(null, result); });
    return () => { active = false; };
  }, [read, apply]);

  return <section aria-labelledby={`live-wall-${eventId}`} className="min-w-0 space-y-3" data-live-prayer-wall="">
    <div className="flex items-center justify-between gap-2">
      <h2 id={`live-wall-${eventId}`} className="text-base font-semibold">{t("title")}</h2>
      <Button variant="outline" size="icon" className="size-11 lg:size-9" aria-label={t("refresh")} disabled={state === "loading"} onClick={() => load(null)}>
        <RefreshCw aria-hidden="true" />
      </Button>
    </div>
    {state === "error" ? <Alert variant="destructive" role="alert"><AlertDescription>{t("failed")}</AlertDescription></Alert>
      : items === null ? <p className="text-sm text-muted-foreground" role="status">{t("loading")}</p>
      : items.length === 0 ? <EmptyState illustration="emptyPrayer" icon={HeartHandshake} title={t("empty")} />
      : <ItemGroup className="gap-2">
        {items.map((item) => <Item key={item.id} role="listitem" variant="outline" className="shadow-soft" data-live-wall-item="">
          <ItemMedia variant="icon"><HeartHandshake aria-hidden="true" /></ItemMedia>
          <ItemContent className="min-w-0">
            <ItemDescription className="line-clamp-none whitespace-pre-wrap break-words text-foreground">{item.body}</ItemDescription>
          </ItemContent>
        </Item>)}
      </ItemGroup>}
    {next && state !== "error" && <Button variant="outline" className="min-h-11 w-full" disabled={state === "loading"} onClick={() => load(next)}>{t("more")}</Button>}
  </section>;
}
