"use client";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, CircleCheck, Globe, MoreHorizontal, Plus, ShieldCheck } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { tapArea } from "@/lib/tap-area";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { useCrmRequest } from "@/components/crm/request";
import { useSettings } from "@/components/settings/settings-context";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { defineStatusTones } from "@/lib/status-tone";

type Identity = SenderSetupData["identities"][number];
type Purpose = "ownership" | "dkim" | "spf" | "bounce" | "dmarc";
type SendingStatus = "active" | "paused" | "suspended";
export type SenderSetupData = {
  identities: { id: string; address: string; purpose: "sender" | "reply-to"; enabled: boolean; ownershipVerified: boolean; displayName: string | null; inUse: boolean; version: number; confirmationPending: boolean; domain: string | null; status: "unverified" | "pending" | "verified" | "failed" }[];
  domains: { id: string; domain: string; version: number; senderCount: number; status: "pending" | "verified" | "failed" | "revoked"; checkedAt: string | null;
    provider?: "synthetic" | "ses"; sendingStatus?: SendingStatus; revokedAt?: string | null; lastErrorCode?: string | null;
    records: { purpose: Purpose; type: string; name: string; value: string }[]; checks: Record<Purpose, boolean> }[];
  mailingAddress: { address: string; version: number };
  readiness: { domain: boolean; sender: boolean; replyTo: boolean; mailingAddress: boolean; unsubscribe: boolean; ready: boolean };
  tenantSendingStatus?: SendingStatus;
};
const tone = defineStatusTones({ verified: "success", pending: "pending", unverified: "neutral", failed: "danger", revoked: "danger" });

/** Sender setup: sender addresses, mailing address, click tracking and a readiness summary. Sending domains live in Settings → Domains. */
export type ClickSettingsData = { clickTracking: boolean; since: string | null; version: number; canEdit: boolean };

export function SenderSetup({ tenantId, initial, clickSettings, embedded }: { tenantId: string; initial: SenderSetupData; clickSettings: ClickSettingsData; /** Inside a drawer that already has the title. */ embedded?: boolean }) {
  const t = useTranslations("NewsletterSender"), request = useCrmRequest(), settings = useSettings();
  const [data, setData] = useState(initial), [error, setError] = useState("");
  const [adding, setAdding] = useState(false), [address, setAddress] = useState(""), [purpose, setPurpose] = useState<"sender" | "reply-to">("sender"), [formError, setFormError] = useState("");
  const [confirming, setConfirming] = useState<SenderSetupData["identities"][number] | null>(null), [code, setCode] = useState(""), [testCode, setTestCode] = useState<string | null>(null), [codeError, setCodeError] = useState("");
  const [naming, setNaming] = useState<Identity | null>(null), [nameValue, setNameValue] = useState(""), [nameError, setNameError] = useState("");
  const [deleting, setDeleting] = useState<Identity | null>(null);
  const [mailing, setMailing] = useState(initial.mailingAddress.address), [mailingState, setMailingState] = useState<"idle" | "saved" | "error" | "changed">("idle");
  // What the box was filled from. A newer address only replaces words the person has not changed; otherwise the save says so first.
  const [mailingFrom, setMailingFrom] = useState(initial.mailingAddress);
  const newest = data.mailingAddress;
  if (newest.version > mailingFrom.version && (mailing === mailingFrom.address || mailing.trim() === newest.address)) { setMailingFrom(newest); setMailing(newest.address); }
  const base = `/api/workspaces/${tenantId}/newsletter`;
  const openDomains = (target?: HTMLElement | null) => {
    if (settings) settings.open("domains", target ?? null, embedded);
  };
  // A typed address that is not saved yet is not thrown away by leaving without a question.
  const { destination, setDestination, leave } = useUnsavedChangesGuard(mailing.trim() !== mailingFrom.address);
  const [clicks, setClicks] = useState(clickSettings), [clicksState, setClicksState] = useState<"idle" | "saving" | "error">("idle");
  async function saveClicks(on: boolean) {
    setClicksState("saving");
    const result = await request<ClickSettingsData>(`${base}/settings`, { method: "PUT", body: { clickTracking: on, version: clicks.version } });
    if (result.ok) { setClicks(result.data); setClicksState("idle"); return; }
    const fresh = await request<ClickSettingsData>(`${base}/settings`, { method: "GET" });
    if (fresh.ok) setClicks(fresh.data);
    setClicksState("error");
  }

  const reload = useCallback(async () => {
    const result = await request<SenderSetupData>(`${base}/sender-setup`, { method: "GET" });
    if (result.ok) setData(result.data);
  }, [base, request]);

  useEffect(() => {
    const onDomainsChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ tenantId?: string }>).detail;
      if (detail?.tenantId === tenantId) void reload();
    };
    window.addEventListener("harvest:newsletter-domains-changed", onDomainsChanged);
    return () => window.removeEventListener("harvest:newsletter-domains-changed", onDomainsChanged);
  }, [reload, tenantId]);

  async function run(call: () => Promise<{ ok: boolean; error?: string }>) {
    setError("");
    const result = await call();
    if (!result.ok) setError(result.error ?? t("failed"));
    await reload();
    return result.ok;
  }

  async function addIdentity() {
    setFormError("");
    const result = await request<{ identity: { id: string } }>(`${base}/sender-identities`, { method: "POST", body: { address, purpose } });
    if (!result.ok) { setFormError(result.status === 409 ? t("exists") : t("invalidAddress")); return; }
    setAdding(false); setAddress(""); await reload();
  }
  async function openConfirm(row: SenderSetupData["identities"][number]) {
    setConfirming(row); setCode(""); setCodeError(""); setTestCode(null);
    const matchedDomain = data.domains.find((d) => d.domain === row.domain);
    if (matchedDomain?.provider === "ses") return;
    const result = await request<{ code: string | null }>(`${base}/sender-identities/${row.id}/test-code`, { method: "GET" });
    if (result.ok) setTestCode(result.data.code);
  }
  async function requestCode(row: SenderSetupData["identities"][number]) {
    const ok = await run(() => request(`${base}/sender-identities/${row.id}`, { method: "PATCH", body: { version: row.version, action: "request-code" } }));
    if (ok) { const fresh = await request<SenderSetupData>(`${base}/sender-setup`, { method: "GET" }); const next = fresh.ok ? fresh.data.identities.find((i) => i.id === row.id) : null; if (next) void openConfirm(next); }
  }
  async function confirm() {
    if (!confirming) return;
    setCodeError("");
    const result = await request(`${base}/sender-identities/${confirming.id}`, { method: "PATCH", body: { version: confirming.version, action: "confirm", code: code.trim() } });
    if (!result.ok) { setCodeError(t("codeInvalid")); return; }
    setConfirming(null); await reload();
  }
  async function saveName() {
    if (!naming) return;
    setNameError("");
    const result = await request(`${base}/sender-identities/${naming.id}`, { method: "PATCH", body: { version: naming.version, displayName: nameValue.trim() || null } });
    if (!result.ok) { setNameError(result.status === 400 ? t("displayNameInvalid") : result.error); return; }
    setNaming(null); await reload();
  }
  /** Runs a confirmed mutation for a ConfirmDialog: the server's message stays in the dialog on failure, a success reloads the page data. */
  async function confirmed(call: () => Promise<{ ok: boolean; error?: string }>) {
    const result = await call();
    if (!result.ok) return result.error ?? t("failed");
    await reload();
  }
  async function saveMailing() {
    setMailingState("idle");
    const result = await request<SenderSetupData["mailingAddress"]>(`${base}/mailing-address`, { method: "PUT", body: { address: mailing, ...(mailingFrom.version ? { version: mailingFrom.version } : {}) } });
    if (result.ok) { setMailingFrom(result.data); setMailingState("saved"); await reload(); return; }
    const fresh = await request<SenderSetupData>(`${base}/sender-setup`, { method: "GET" });
    if (!fresh.ok || fresh.data.mailingAddress.version === mailingFrom.version) { setMailingState("error"); return; }
    // Someone else saved meanwhile: their address is shown, the typed one stays, and saving again replaces theirs knowingly.
    setData(fresh.data); setMailingFrom(fresh.data.mailingAddress); setMailingState("changed");
  }

  const readyItems: { key: keyof Omit<SenderSetupData["readiness"], "ready">; href: string }[] = [
    { key: "domain", href: "?settings=domains" }, { key: "sender", href: "#sender-addresses" }, { key: "replyTo", href: "#sender-addresses" },
    { key: "mailingAddress", href: "#sender-mailing" }, { key: "unsubscribe", href: "#sender-readiness" }];
  const columns: DataTableColumn[] = [
    { id: "address", header: t("columns.address"), card: "title" }, { id: "kind", header: t("columns.kind") }, { id: "status", header: t("columns.status") },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions", className: "w-16" }];
  const rows: DataTableRow[] = data.identities.map((row) => ({ id: row.id, label: row.address, cells: {
    address: <span className="flex min-h-11 min-w-0 flex-col justify-center"><span className="truncate font-medium">{row.displayName ?? row.address}</span>
      {row.displayName && <span className="truncate text-xs text-muted-foreground">{row.address}</span>}</span>,
    kind: t(row.purpose === "sender" ? "kindSender" : "kindReplyTo"),
    status: <span className="flex flex-wrap items-center gap-2"><StatusBadge tone={row.enabled ? tone(row.status) : "neutral"} label={row.enabled ? t(`status.${row.status}`) : t("status.off")} />
      {row.status === "failed" && row.enabled && <span className="text-xs text-muted-foreground">{t("domainNotVerified")}</span>}</span>,
    actions: <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("menu", { address: row.address })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {row.enabled && !row.ownershipVerified && <DropdownMenuItem className="min-h-11" onSelect={() => (row.confirmationPending ? void openConfirm(row) : void requestCode(row))}>{row.confirmationPending ? t("enterCode") : t("sendCode")}</DropdownMenuItem>}
        {row.enabled && !row.ownershipVerified && row.confirmationPending && <DropdownMenuItem className="min-h-11" onSelect={() => void requestCode(row)}>{t("newCode")}</DropdownMenuItem>}
        {row.purpose === "sender" && <DropdownMenuItem className="min-h-11" onSelect={() => { setNaming(row); setNameValue(row.displayName ?? ""); setNameError(""); }}>{t("editName")}</DropdownMenuItem>}
        <DropdownMenuItem className="min-h-11" onSelect={() => void run(() => request(`${base}/sender-identities/${row.id}`, { method: "PATCH", body: { version: row.version, enabled: !row.enabled } }))}>{row.enabled ? t("turnOff") : t("turnOn")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11 text-destructive focus:text-destructive" onSelect={() => setDeleting(row)}>{t("delete")}</DropdownMenuItem>
      </DropdownMenuContent></DropdownMenu>,
  } }));

  return <div className="min-w-0 space-y-8" data-sender-setup>
    {!embedded && <header className="space-y-1"><h1 className="text-page-title font-semibold tracking-tight">{t("heading")}</h1></header>}
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {data.tenantSendingStatus && data.tenantSendingStatus !== "active" && (
      <Alert variant="destructive" data-tenant-sending-status={data.tenantSendingStatus}>
        <AlertDescription>
          {data.tenantSendingStatus === "suspended" ? t("tenantSuspendedTitle") : t("tenantPausedTitle")}
        </AlertDescription>
      </Alert>
    )}

    <section id="sender-readiness" aria-labelledby="sender-readiness-title" className="space-y-3 rounded-lg border bg-card p-4 sm:p-6" data-readiness={data.readiness.ready ? "ready" : "missing"}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="sender-readiness-title" className="text-base font-semibold">{data.readiness.ready ? t("ready") : t("notReady")}</h2>
        <p className="text-sm text-muted-foreground">{t("sendingOff")}</p></div>
      <ul className="grid gap-1 sm:grid-cols-2">{readyItems.map(({ key, href }) => { const ok = data.readiness[key];
        return <li key={key} data-ready-item={key} data-ok={ok}>{ok
          ? <span className="flex min-h-11 items-center gap-2 text-sm"><CircleCheck className="size-4 text-primary" aria-hidden="true" />{t(`readiness.${key}.ok`)}</span>
          : key === "domain" && settings
            ? <button type="button" onClick={(event) => openDomains(event.currentTarget)} className="flex min-h-11 items-center gap-2 text-sm underline-offset-4 hover:underline"><CircleAlert className="size-4 text-destructive" aria-hidden="true" />{t(`readiness.${key}.missing`)}</button>
            : <a href={href} className="flex min-h-11 items-center gap-2 text-sm underline-offset-4 hover:underline"><CircleAlert className="size-4 text-destructive" aria-hidden="true" />{t(`readiness.${key}.missing`)}</a>}</li>; })}</ul>
    </section>

    <section id="sender-addresses" aria-labelledby="sender-addresses-title" className="scroll-mt-20 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="sender-addresses-title" className="text-lg font-semibold">{t("addresses")}</h2>
        <Button type="button" className="min-h-11" onClick={() => { setAdding(true); setFormError(""); }}><Plus aria-hidden="true" />{t("addAddress")}</Button></div>
      {data.identities.length === 0 ? <EmptyState icon={ShieldCheck} size="compact" title={t("addressesEmpty")} />
        : <DataTable label={t("addresses")} columns={columns} rows={rows} />}
    </section>

    <section id="sender-domains" aria-labelledby="sender-domains-title" className="scroll-mt-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4 sm:px-6">
      <div className="flex items-center gap-2">
        <Globe className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 id="sender-domains-title" className="text-base font-semibold">{t("domains")}</h2>
      </div>
      {settings
        ? <Button type="button" variant="outline" className="min-h-11" onClick={(event) => openDomains(event.currentTarget)}>{t("manageDomains")}</Button>
        : <Button asChild variant="outline" className="min-h-11"><a href="?settings=domains">{t("manageDomains")}</a></Button>}
    </section>

    <section id="sender-mailing" aria-labelledby="sender-mailing-title" className="scroll-mt-20 space-y-3">
      <h2 id="sender-mailing-title" className="text-lg font-semibold">{t("mailing")}</h2>
      <form className="max-w-xl space-y-3" onSubmit={(e) => { e.preventDefault(); void saveMailing(); }}>
        <div className="space-y-2"><Label htmlFor="sender-mailing-address" className="sr-only">{t("mailingLabel")}</Label>
          <Textarea id="sender-mailing-address" rows={3} maxLength={300} value={mailing} onChange={(e) => { setMailing(e.target.value); setMailingState("idle"); }} /></div>
        <div className="flex flex-wrap items-center gap-3"><Button type="submit" className="min-h-11">{t("save")}</Button>
          <span role="status" aria-live="polite" className="text-sm text-muted-foreground">{mailingState === "saved" ? t("saved") : mailingState === "error" ? t("failed") : mailingState === "changed" ? t("mailingChanged", { address: data.mailingAddress.address }) : ""}</span></div>
      </form>
    </section>

    <section id="sender-clicks" aria-labelledby="sender-clicks-title" className="scroll-mt-20 space-y-3" data-click-tracking={clicks.clickTracking ? "on" : "off"}>
      <h2 id="sender-clicks-title" className="text-lg font-semibold">{t("clicks.title")}</h2>
      <div className="flex max-w-xl items-start gap-3">
        <Switch id="sender-click-tracking" className={`mt-1 ${tapArea.switch}`} checked={clicks.clickTracking} disabled={!clicks.canEdit || clicksState === "saving"}
          aria-describedby="sender-click-tracking-description" onCheckedChange={(on) => void saveClicks(on)} />
        <div className="min-w-0 space-y-1">
          <Label htmlFor="sender-click-tracking" className="flex min-h-11 items-center text-sm font-medium sm:min-h-0">{t("clicks.label")}</Label>
          <p id="sender-click-tracking-description" className="text-sm text-muted-foreground">{t("clicks.description")}</p>
          {!clicks.canEdit && <p className="text-sm text-muted-foreground">{t("clicks.ownerOnly")}</p>}
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{clicksState === "error" ? t("failed") : ""}</p>
        </div>
      </div>
    </section>

    {adding && <QuickSheet formId="sender-address" title={t("addAddress")} submitLabel={t("add")} busyLabel={t("add")} busy={false} submitDisabled={!address.trim()} error={formError} onClose={() => setAdding(false)} onSubmit={() => void addIdentity()}>
      <QuickField id="sender-address" label={t("columns.address")}><Input id="sender-address" type="email" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="off" /></QuickField>
      <QuickField id="sender-kind" label={t("columns.kind")}><NativeSelect id="sender-kind" className="w-full" value={purpose} onChange={(e) => setPurpose(e.target.value as "sender" | "reply-to")}>
        <NativeSelectOption value="sender">{t("kindSender")}</NativeSelectOption><NativeSelectOption value="reply-to">{t("kindReplyTo")}</NativeSelectOption></NativeSelect></QuickField>
    </QuickSheet>}

    <Dialog open={!!naming} onOpenChange={(open) => { if (!open) setNaming(null); }}><DialogContent><DialogHeader><DialogTitle>{t("editName")}</DialogTitle><DialogDescription>{naming?.address}</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
        <div className="space-y-2"><Label htmlFor="sender-display-name">{t("displayName")}</Label><Input id="sender-display-name" className="min-h-11" maxLength={80} value={nameValue} onChange={(e) => setNameValue(e.target.value)} autoComplete="off" aria-invalid={nameError ? true : undefined} /></div>
        {nameError && <p role="alert" className="text-sm text-destructive">{nameError}</p>}
        <DialogFooter><Button type="button" variant="outline" className="min-h-11" onClick={() => setNaming(null)}>{t("cancel")}</Button><Button type="submit" className="min-h-11">{t("save")}</Button></DialogFooter>
      </form></DialogContent></Dialog>

    <ConfirmDialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }} title={t("deleteTitle", { address: deleting?.address ?? "" })} description={t("deleteBody")}
      confirmLabel={t("delete")} cancelLabel={t("cancel")} onConfirm={() => deleting ? confirmed(() => request(`${base}/sender-identities/${deleting.id}`, { method: "DELETE", body: { version: deleting.version } })) : undefined} />

    <Dialog open={!!confirming} onOpenChange={(open) => { if (!open) setConfirming(null); }}><DialogContent><DialogHeader><DialogTitle>{t("confirmTitle")}</DialogTitle><DialogDescription>{confirming?.address}</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
        <div className="space-y-2"><Label htmlFor="sender-code">{t("code")}</Label><Input id="sender-code" className="min-h-11" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" /></div>
        {testCode && <p className="flex flex-wrap items-center gap-2 text-sm" data-test-code><span className="text-muted-foreground">{t("testCode")}</span><Button type="button" variant="outline" className="min-h-11" onClick={() => setCode(testCode)}>{t("useCode")}</Button></p>}
        {codeError && <p role="alert" className="text-sm text-destructive">{codeError}</p>}
        <DialogFooter><Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirming(null)}>{t("cancel")}</Button><Button type="submit" className="min-h-11" disabled={!code.trim()}>{t("confirm")}</Button></DialogFooter>
      </form></DialogContent></Dialog>
    <AlertDialog open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t("leave.title")}</AlertDialogTitle><AlertDialogDescription>{t("leave.body")}</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel className="min-h-11">{t("leave.stay")}</AlertDialogCancel><AlertDialogAction variant="destructive" className="min-h-11" onClick={leave}>{t("leave.leave")}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </div>;
}
