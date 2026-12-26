"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { HeartHandshake, RefreshCw } from "lucide-react";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useCrmRequest } from "@/components/crm/request";

type Review = { id: string; body: string; authorName: string | null; identity: "named" | "anonymous"; state: "new" | "in_prayer"; wallOptIn: boolean; onWall: boolean; createdAt: string };
type Action = "pray" | "publish" | "unpublish" | "archive";

/**
 * The host team's prayer request queue (L4), on the shared DataTable (tables15 queue pattern of the follow-up queue): the request, who sent it (owners,
 * admins and moderators always see the sender, even for a request anonymous to the wall), the author's own choice of named or anonymous, its state, the wall opt-in and when it arrived, with Praying, Publish to the wall (only with the author's opt-in), Remove from
 * the wall and Archive. Every read is audited by the server before the text is opened, so the queue is read when the tab opens or on Refresh, never
 * on a timer. Closed requests leave the queue.
 */
export function LivePrayerQueue({ slug, eventId, onCount }: { slug: string; eventId: string; onCount?: (count: number) => void }) {
  const t = useTranslations("CommunityLive.prayerQueue"), moment = useMoment(), request = useCrmRequest();
  const base = `/api/communities/${slug}/live/${eventId}/prayer/review`;
  const [rows, setRows] = useState<Review[] | null>(null), [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading"), [busy, setBusy] = useState(""), [error, setError] = useState("");

  const read = useCallback((after: string | null) => request<{ requests: Review[]; nextCursor: string | null }>(`${base}${after ? `?after=${after}` : ""}`, { method: "GET" }), [base, request]);
  const apply = useCallback((after: string | null, result: Awaited<ReturnType<typeof read>>) => {
    if (!result.ok) { setState("error"); return; }
    setRows((current) => after && current ? [...current, ...result.data.requests] : result.data.requests);
    setNext(result.data.nextCursor); setState("ready");
  }, []);
  // The control room's "new requests" figure follows the rows shown here.
  const fresh = rows?.filter((row) => row.state === "new").length ?? null;
  useEffect(() => { if (fresh !== null) onCount?.(fresh); }, [fresh, onCount]);
  const load = (after: string | null) => { setState("loading"); void read(after).then((result) => apply(after, result)); };
  useEffect(() => {
    let active = true;
    void read(null).then((result) => { if (active) apply(null, result); });
    return () => { active = false; };
  }, [read, apply]);

  async function act(row: Review, action: Action) {
    setBusy(row.id); setError("");
    const result = await request<{ id: string; state: "new" | "in_prayer" | "closed"; onWall: boolean }>(`${base}/${row.id}`, { method: "PATCH", body: { action } });
    setBusy("");
    if (!result.ok) { setError(result.error); return; }
    setRows((current) => (current ?? []).flatMap((item) => item.id !== row.id ? [item] : result.data.state === "closed" ? [] : [{ ...item, state: result.data.state as Review["state"], onWall: result.data.onWall }]));
  }

  const columns: DataTableColumn[] = [
    { id: "request", header: t("columns.request"), card: "title" },
    { id: "sender", header: t("columns.sender") },
    { id: "identity", header: t("columns.identity") },
    { id: "state", header: t("columns.state") },
    { id: "wall", header: t("columns.wall"), showFrom: "@lg" },
    { id: "received", header: t("columns.received"), showFrom: "@lg" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, card: "actions", align: "end" },
  ];
  const tableRows: DataTableRow[] = (rows ?? []).map((row) => ({ id: row.id, label: t("rowLabel"), cells: {
    request: <p className="max-w-prose whitespace-pre-wrap break-words" data-prayer-body="">{row.body}</p>,
    sender: <span className="break-words" data-prayer-sender="">{row.authorName ?? t("noName")}</span>,
    identity: <StatusBadge tone={row.identity === "anonymous" ? "pending" : "neutral"} label={t(`identity.${row.identity}`)} />,
    state: <StatusBadge tone={row.state === "new" ? "warning" : "info"} label={t(`states.${row.state}`)} dot />,
    wall: t(row.onWall ? "wall.on" : row.wallOptIn ? "wall.asked" : "wall.no"),
    received: <time dateTime={row.createdAt}>{moment(new Date(row.createdAt), { dateStyle: "medium", timeStyle: "short" })}</time>,
    actions: <div className="flex flex-wrap justify-end gap-2">
      {row.state === "new" && <Button variant="outline" className="min-h-11 lg:min-h-8" disabled={busy === row.id} onClick={() => void act(row, "pray")}>{t("actions.pray")}</Button>}
      {row.wallOptIn && !row.onWall && <Button variant="outline" className="min-h-11 lg:min-h-8" disabled={busy === row.id} onClick={() => void act(row, "publish")}>{t("actions.publish")}</Button>}
      {row.onWall && <Button variant="outline" className="min-h-11 lg:min-h-8" disabled={busy === row.id} onClick={() => void act(row, "unpublish")}>{t("actions.unpublish")}</Button>}
      <Button variant="ghost" className="min-h-11 lg:min-h-8" disabled={busy === row.id} onClick={() => void act(row, "archive")}>{t("actions.archive")}</Button>
    </div>,
  } }));
  return <div className="space-y-3" data-live-prayer-queue="">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold">{t("title")}</h3>
      <Button variant="outline" className="min-h-11 lg:min-h-9" disabled={state === "loading"} onClick={() => void load(null)}><RefreshCw aria-hidden="true" />{t("refresh")}</Button>
    </div>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <DataTable label={t("title")} columns={columns} rows={tableRows} state={state === "error" ? "error" : rows === null ? "loading" : "ready"} loadingLabel={t("loading")}
      error={<Alert variant="destructive"><AlertDescription>{t("failed")}</AlertDescription></Alert>}
      empty={<EmptyState illustration="emptyPrayer" icon={HeartHandshake} title={t("empty")} />}
      pagination={next ? <Button variant="outline" className="min-h-11" onClick={() => void load(next)}>{t("more")}</Button> : undefined} />
  </div>;
}
