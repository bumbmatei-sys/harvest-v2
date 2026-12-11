/** Derived from Shadcn UI Kit item dashboard-modal2 (premium), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckIcon, CopyIcon, ExternalLink, Globe } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useDocsCall } from "@/components/docs/docs-api";
import { copyText } from "@/lib/copy-text";
import { publicDocHref } from "@/lib/docs-list";
import type { Sharing } from "@/server/docs-sharing";

/**
 * Public tab of the share sheet: Publish on the web, then the kit's read-only link field with an inline copy button and a tooltip that confirms the
 * copy, Preview and Unpublish. Uses the existing doc public link (`/public-link`): it is offered only where the deployment allows it (otherwise the
 * Publish button is disabled as Coming soon), needs an explicit approval, and its address is shown once, when it is made (only a hash is stored).
 */
export function SharePublic({ tenantId, docId, origin, onChanged }: { tenantId: string; docId: string; origin: string; onChanged: () => void }) {
  const t = useTranslations("Docs"), call = useDocsCall(tenantId, docId);
  const [state, setState] = useState<Sharing["publicLink"] & { manage: boolean } | null>(null), [error, setError] = useState(""), [approved, setApproved] = useState(false), [token, setToken] = useState(""), [copied, setCopied] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; void call<Sharing>("GET", "/sharing").then((r) => { if (!live) return; if (r.ok) setState({ ...r.data.publicLink, manage: r.data.canManage }); else setError(r.error); }); return () => { live = false; }; }, [call]);
  async function set(enabled: boolean) {
    setBusy(true); setError("");
    const r = await call<{ enabled: boolean; token: string | null }>("POST", "/public-link", { enabled, approved: enabled });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setState((s) => s && { ...s, enabled: r.data.enabled }); setToken(r.data.token ?? ""); setApproved(false); onChanged();
  }
  const link = token ? `${origin}${publicDocHref(token)}` : "";
  async function copy() { if (await copyText(link)) { setCopied(true); setTimeout(() => setCopied(false), 1500); } }
  if (!state) return <div className="p-4">{error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}</div>;
  return <div className="flex flex-col gap-4 p-4" data-share-public>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {!state.enabled ? <div className="flex flex-col items-center gap-3 py-8 text-center">
      <Globe className="size-12 text-primary" aria-hidden="true" />
      <h3 className="text-base font-semibold">{t("publishOnWeb")}</h3>
      {state.available && state.manage && <label className="flex min-h-11 items-center gap-2 text-start text-sm"><input type="checkbox" className="size-4" checked={approved} onChange={(e) => setApproved(e.target.checked)} />{t("publicLinkApprove")}</label>}
      <Button type="button" variant="outline" className="min-h-11 w-full rounded-full" disabled={!state.available || !state.manage || !approved || busy} onClick={() => void set(true)}>{t("publish")}</Button>
      {!state.available && <Badge variant="outline">{t("comingSoon")}</Badge>}
    </div> : <>
      {link ? <Field><FieldLabel htmlFor="doc-public-link">{t("publicLink")}</FieldLabel>
        <InputGroup className="min-h-11"><InputGroupInput id="doc-public-link" value={link} readOnly data-public-url />
          <InputGroupAddon align="inline-end"><TooltipProvider><Tooltip><TooltipTrigger asChild>
            <InputGroupButton size="icon-xs" className="size-11 lg:size-7" aria-label={t("copyLink")} onClick={() => void copy()}>{copied ? <CheckIcon /> : <CopyIcon />}</InputGroupButton>
          </TooltipTrigger><TooltipContent>{copied ? t("linkCopied") : t("copyLink")}</TooltipContent></Tooltip></TooltipProvider></InputGroupAddon></InputGroup></Field>
        : <p className="flex items-center gap-2 text-sm"><Globe className="size-4 text-primary" aria-hidden="true" />{t("publishedOnWeb")}</p>}
      {link && <Button asChild variant="outline" className="min-h-11"><a href={link} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("preview")}</a></Button>}
      {state.manage && <Button type="button" variant="destructive" className="min-h-11 rounded-full" disabled={busy} onClick={() => void set(false)}>{t("unpublish")}</Button>}
    </>}
  </div>;
}
