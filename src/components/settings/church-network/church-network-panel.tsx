"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Network, Plus } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { groupChurchLinks, linkRole, type ChurchLink } from "@/lib/church-network-ui";
import { notify } from "@/lib/toast";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChurchLinkList, type LinkAction } from "./church-link-list";
import { ChurchOutreachCard } from "./church-outreach-card";
import { LinkChurchDialog } from "./link-church-dialog";

type Counts = Record<string, number | "error">;

/**
 * Settings > Church network (owners only, as the church network routes): requests to answer, requests sent, linked churches, and for each church
 * this ministry links to as the parent, its active outreach campaign count. Composes list-block18, stat-card17, dashboard-modal3 and alert-dialog1
 * (ConfirmDialog); every change goes through the routes and the database decides.
 */
export function ChurchNetworkPanel({ tenantId }: { tenantId: string }) {
  const t = useTranslations("ChurchNetworkSettings"), phone = useMediaQuery("(max-width: 1023.98px)"), request = useRequest();
  const [links, setLinks] = useState<ChurchLink[] | "error" | null>(null), [counts, setCounts] = useState<Counts>({}), [attempt, setAttempt] = useState(0);
  const [linking, setLinking] = useState(false), [pending, setPending] = useState<{ action: LinkAction; link: ChurchLink } | null>(null);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController(), base = `/api/workspaces/${tenantId}/church-network`;
    void (async () => {
      try {
        const response = await fetch(base, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const loaded = ((await response.json()) as { links: ChurchLink[] }).links;
        if (controller.signal.aborted) return;
        setLinks(loaded);
        const parents = groupChurchLinks(loaded, tenantId).parentLinks;
        const entries = await Promise.all(parents.map(async (link) => {
          try {
            const reply = await fetch(`${base}/${link.id}`, { cache: "no-store", signal: controller.signal });
            return [link.id, reply.ok ? ((await reply.json()) as { activeOutreachCampaigns: number }).activeOutreachCampaigns : "error"] as const;
          } catch { return [link.id, "error"] as const; }
        }));
        if (!controller.signal.aborted) setCounts(Object.fromEntries(entries));
      } catch { if (!controller.signal.aborted) setLinks((current) => current ?? "error"); }
    })();
    return () => controller.abort();
  }, [tenantId, attempt]);
  const grouped = useMemo(() => Array.isArray(links) ? groupChurchLinks(links, tenantId) : null, [links, tenantId]);

  if (links === null) return <div className="space-y-3" aria-busy="true" data-testid="church-network-loading"><Skeleton className="h-11 w-full max-w-sm" /><Skeleton className="h-32 w-full" /></div>;
  if (links === "error" || !grouped) return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={() => { setLinks(null); reload(); }}>{t("retry")}</Button></AlertDescription></Alert>;

  const roleOf = (link: ChurchLink) => linkRole(link, tenantId);
  const name = (link: ChurchLink) => link.counterpartName ?? t("unnamed");
  const open = <Button type="button" className="max-lg:min-h-11" onClick={() => setLinking(true)} data-link-church-open=""><Plus aria-hidden="true" />{t("linkChurch")}</Button>;
  const confirm = pending && {
    accept: { title: t("confirm.acceptTitle", { name: name(pending.link) }), body: t("confirm.acceptBody", { name: name(pending.link) }), label: t("acceptShort"), tone: "neutral" as const },
    decline: { title: t("confirm.declineTitle"), body: t("confirm.declineBody", { name: name(pending.link) }), label: t("confirm.decline"), tone: "destructive" as const },
    cancel: { title: t("confirm.cancelTitle"), body: t("confirm.cancelBody", { name: name(pending.link) }), label: t("confirm.cancel"), tone: "destructive" as const },
    unlink: { title: t("confirm.unlinkTitle", { name: name(pending.link) }), body: t("confirm.unlinkBody"), label: t("confirm.unlink"), tone: "destructive" as const },
  }[pending.action];

  return <div className="space-y-6" data-church-network-panel="">
    {links.length > 0 && <div className="flex items-center justify-end gap-2">
      {phone ? <PhoneRoundButton label={t("linkChurch")} onClick={() => setLinking(true)} data-link-church-open=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton> : open}
    </div>}
    {links.length === 0 && <EmptyState icon={Network} size="compact" title={t("empty")} action={open} />}
    <ChurchLinkList id="church-requests-in" heading={t("groups.incoming")} links={grouped.incoming} roleOf={roleOf} onAction={(action, link) => setPending({ action, link })} />
    {grouped.parentLinks.length > 0 && <section aria-labelledby="church-outreach" className="space-y-2" data-church-outreach-cards="">
      <h3 id="church-outreach" className="text-sm font-semibold">{t("groups.outreach")}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {grouped.parentLinks.map((link) => <ChurchOutreachCard key={link.id} name={name(link)} count={counts[link.id] ?? null} />)}
      </div>
    </section>}
    <ChurchLinkList id="church-linked" heading={t("groups.linked")} links={grouped.linked} roleOf={roleOf} onAction={(action, link) => setPending({ action, link })} />
    <ChurchLinkList id="church-requests-out" heading={t("groups.outgoing")} links={grouped.outgoing} roleOf={roleOf} onAction={(action, link) => setPending({ action, link })} />
    <LinkChurchDialog tenantId={tenantId} open={linking} links={links} onOpenChange={setLinking}
      onRequested={(church) => { notify.success(t("requested", { name: church }), { id: "church-link" }); reload(); }} />
    <ConfirmDialog open={pending !== null} onOpenChange={(next) => { if (!next) setPending(null); }} tone={confirm?.tone ?? "destructive"} title={confirm?.title ?? ""}
      description={confirm?.body ?? ""} cancelLabel={t("confirm.keep")} confirmLabel={confirm?.label ?? ""}
      onConfirm={async () => {
        if (!pending) return;
        const path = `/api/workspaces/${tenantId}/church-network/${pending.link.id}`;
        const result = await request(path, pending.action === "accept" ? { method: "PATCH", body: { accept: true } } : { method: "DELETE" });
        if (!result.ok) return result.error;
        notify.success(t(`done.${pending.action}`, { name: name(pending.link) }), { id: "church-link" });
        reload();
      }} />
  </div>;
}
