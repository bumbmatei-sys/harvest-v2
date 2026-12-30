"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { Globe, MoreHorizontal, Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CopyButton } from "@/components/copy-button";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import { useCrmRequest } from "@/components/crm/request";
import { defineStatusTones } from "@/lib/status-tone";
import type { SenderSetupData } from "@/components/newsletter/sender-setup";

type Domain = SenderSetupData["domains"][number];
type Purpose = "ownership" | "dkim" | "spf" | "bounce" | "dmarc";

const tone = defineStatusTones({ verified: "success", pending: "pending", unverified: "neutral", failed: "danger", revoked: "danger" });
const purposes: Purpose[] = ["ownership", "dkim", "spf", "bounce", "dmarc"];

export const NEWSLETTER_DOMAINS_CHANGED_EVENT = "harvest:newsletter-domains-changed";

function notifyDomainsChanged(tenantId: string) {
  window.dispatchEvent(new CustomEvent(NEWSLETTER_DOMAINS_CHANGED_EVENT, { detail: { tenantId } }));
}

/**
 * Settings → Domains: sending-domain verification, DNS instructions, reissue, revoke, and remove.
 * Uses the existing `/newsletter/sender-setup` and `/newsletter/sender-domains*` endpoints.
 */
export function DomainsPanel({ tenantId }: { tenantId: string }) {
  const t = useTranslations("NewsletterSender"), moment = useMoment(), request = useCrmRequest();
  const base = `/api/workspaces/${tenantId}/newsletter`;
  const [data, setData] = useState<SenderSetupData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busyKeys, setBusyKeys] = useState<Set<string>>(() => new Set());
  const [domain, setDomain] = useState("");
  const [domainError, setDomainError] = useState("");
  const [removing, setRemoving] = useState<Domain | null>(null);
  const [reissuing, setReissuing] = useState<Domain | null>(null);
  const [revoking, setRevoking] = useState<Domain | null>(null);

  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);
  const addingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const setKeyBusy = useCallback((key: string, busy: boolean) => {
    if (!mountedRef.current) return;
    setBusyKeys((prev) => {
      const next = new Set(prev);
      if (busy) next.add(key); else next.delete(key);
      return next;
    });
  }, []);

  const reload = useCallback(async () => {
    const seq = ++requestSeqRef.current;
    const result = await request<SenderSetupData>(`${base}/sender-setup`, { method: "GET" });
    if (!mountedRef.current || seq !== requestSeqRef.current) return;
    if (result.ok) {
      setData(result.data);
      setLoadError("");
    } else {
      setLoadError(result.error ?? t("failed"));
    }
    setLoading(false);
  }, [base, request, t]);

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    void (async () => {
      const result = await request<SenderSetupData>(`${base}/sender-setup`, { method: "GET" });
      if (!mountedRef.current || seq !== requestSeqRef.current) return;
      if (result.ok) {
        setData(result.data);
        setLoadError("");
      } else {
        setLoadError(result.error ?? t("failed"));
      }
      setLoading(false);
    })();
  }, [base, request, t]);

  async function run(key: string, call: () => Promise<{ ok: boolean; error?: string }>) {
    if (busyKeys.has(key)) return false;
    setKeyBusy(key, true);
    setError("");
    try {
      const result = await call();
      if (!mountedRef.current) return result.ok;
      if (!result.ok) setError(result.error ?? t("failed"));
      else notifyDomainsChanged(tenantId);
      await reload();
      return result.ok;
    } finally {
      setKeyBusy(key, false);
    }
  }

  /** Runs a confirmed mutation for a ConfirmDialog: the server's message stays in the dialog on failure, a success reloads the data. */
  async function confirmed(call: () => Promise<{ ok: boolean; error?: string }>) {
    const result = await call();
    if (!result.ok) return result.error ?? t("failed");
    notifyDomainsChanged(tenantId);
    await reload();
  }

  async function addDomain() {
    if (addingRef.current || !domain.trim()) return;
    addingRef.current = true;
    setKeyBusy("add-domain", true);
    setDomainError("");
    try {
      const result = await request(`${base}/sender-domains`, { method: "POST", body: { domain } });
      if (!mountedRef.current) return;
      if (!result.ok) { setDomainError(result.status === 409 ? t("domainExists") : t("domainInvalid")); return; }
      setDomain("");
      notifyDomainsChanged(tenantId);
      await reload();
    } finally {
      addingRef.current = false;
      setKeyBusy("add-domain", false);
    }
  }

  const checked = (value: string | null) => value ? t("lastChecked", { when: moment(new Date(value), { dateStyle: "medium", timeStyle: "short" }) }) : t("neverChecked");

  if (loading) return <p className="text-sm text-muted-foreground" role="status">{t("domainStatus.pending")}</p>;
  if (loadError && !data) return <Alert variant="destructive"><AlertDescription>{loadError}</AlertDescription></Alert>;
  const domains = data?.domains ?? [];
  const addingDomain = busyKeys.has("add-domain");

  return <div className="min-w-0 space-y-6" data-settings-domains>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {data?.tenantSendingStatus && data.tenantSendingStatus !== "active" && (
      <Alert variant="destructive" data-tenant-sending-status={data.tenantSendingStatus}>
        <AlertDescription>
          {data.tenantSendingStatus === "suspended" ? t("tenantSuspendedTitle") : t("tenantPausedTitle")}
        </AlertDescription>
      </Alert>
    )}

    <section id="settings-domains-section" aria-labelledby="settings-domains-title" className="space-y-4">
      <h3 id="settings-domains-title" className="text-base font-semibold">{t("domains")}</h3>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void addDomain(); }}>
        <div className="min-w-52 flex-1 space-y-2 sm:max-w-sm"><Label htmlFor="sender-domain">{t("domain")}</Label>
          <Input id="sender-domain" className="min-h-11" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder={t("domainPlaceholder")} autoComplete="off" aria-invalid={domainError ? true : undefined} aria-describedby={domainError ? "sender-domain-error" : undefined} /></div>
        <Button type="submit" className="min-h-11" disabled={addingDomain || !domain.trim()}><Plus aria-hidden="true" />{t("addDomain")}</Button>
        {domainError && <p id="sender-domain-error" role="alert" className="w-full text-sm text-destructive">{domainError}</p>}
      </form>
      {domains.length === 0 ? <EmptyState icon={Globe} size="compact" title={t("domainsEmpty")} />
        : <div className="space-y-6">{domains.map((d) => {
          const isRevoked = d.status === "revoked" || Boolean(d.revokedAt);
          return <FormSection key={d.id} title={d.domain} as="section" actions={<><StatusBadge tone={tone(isRevoked ? "revoked" : d.status)} label={t(`domainStatus.${isRevoked ? "revoked" : d.status}`)} />
          <Button type="button" variant="outline" className="min-h-11" disabled={isRevoked || busyKeys.has("verify-" + d.id)} onClick={() => void run("verify-" + d.id, () => request(`${base}/sender-domains/${d.id}/verify`, { method: "POST", body: {} }))}>{t("verify")}</Button>
          <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("domainMenu", { domain: d.domain })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">{!isRevoked && <DropdownMenuItem className="min-h-11" onSelect={() => setReissuing(d)}>{t("reissue")}</DropdownMenuItem>}
              {!isRevoked && <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" onSelect={() => setRevoking(d)}>{t("revokeDomain")}</DropdownMenuItem>}
              <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" onSelect={() => setRemoving(d)}>{t("removeDomain")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu></>}>
          {!isRevoked && d.sendingStatus && d.sendingStatus !== "active" && (
            <Alert variant="destructive" data-domain-sending-status={d.sendingStatus}>
              <AlertDescription>{d.sendingStatus === "suspended" ? t("domainSuspended") : t("domainPaused")}</AlertDescription>
            </Alert>
          )}
          <p className="text-sm text-muted-foreground" data-last-checked>{checked(d.checkedAt)}</p>
          {purposes.map((p) => { const records = d.records.filter((r) => r.purpose === p); if (!records.length) return null;
            const recordStatus = isRevoked ? "revoked" : d.checkedAt ? (d.checks[p] ? "verified" : "failed") : "pending";
            return <div key={p} className="space-y-2" data-record-group={p}>
              <h4 className="flex flex-wrap items-center gap-2 text-sm font-medium">{t(`purpose.${p}`)}
                <StatusBadge tone={tone(recordStatus)} label={t(`domainStatus.${recordStatus}`)} /></h4>
              <DataTable fixed label={t(`purpose.${p}`)} columns={[{ id: "type", header: t("columns.type"), className: "w-24" }, { id: "host", header: t("columns.host"), className: "w-[40%] whitespace-normal" }, { id: "value", header: t("columns.value"), className: "whitespace-normal" }]}
                rows={records.map((r, i) => ({ id: p + i, label: r.name, cells: {
                  type: r.type,
                  host: <span className="flex items-center gap-1"><code className="min-w-0 break-all text-xs">{r.name}</code><CopyButton value={r.name} label={t("copyHost", { host: r.name })} /></span>,
                  value: <span className="flex items-center gap-1"><code className="min-w-0 break-all text-xs">{r.value}</code><CopyButton value={r.value} label={t("copyValue", { host: r.name })} /></span> } }))} /></div>; })}
        </FormSection>; })}</div>}
    </section>

    <ConfirmDialog open={!!removing} onOpenChange={(open) => { if (!open) setRemoving(null); }} title={t("removeDomainTitle", { domain: removing?.domain ?? "" })} description={t("removeDomainBody")}
      confirmLabel={t("removeDomain")} cancelLabel={t("cancel")} onConfirm={() => removing ? confirmed(() => request(`${base}/sender-domains/${removing.id}`, { method: "DELETE", body: { version: removing.version } })) : undefined} />
    <ConfirmDialog open={!!revoking} onOpenChange={(open) => { if (!open) setRevoking(null); }} title={t("revokeDomainTitle", { domain: revoking?.domain ?? "" })} description={t("revokeDomainBody")}
      confirmLabel={t("revokeDomain")} cancelLabel={t("cancel")} onConfirm={() => revoking ? confirmed(() => request(`${base}/sender-domains/${revoking.id}/revoke`, { method: "POST", body: {} })) : undefined} />
    <ConfirmDialog tone="neutral" open={!!reissuing} onOpenChange={(open) => { if (!open) setReissuing(null); }} title={t("reissueTitle", { domain: reissuing?.domain ?? "" })} description={t("reissueBody")}
      confirmLabel={t("reissue")} cancelLabel={t("cancel")} onConfirm={() => reissuing ? confirmed(() => request(`${base}/sender-domains/${reissuing.id}/reissue`, { method: "POST", body: { version: reissuing.version } })) : undefined} />
  </div>;
}
