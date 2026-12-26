"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Ellipsis } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TypeCards } from "@/components/campaigns/type-cards";
import { useRequest } from "@/hooks/use-request";
import type { DraftView } from "@/lib/campaign-wizard-form";
import type { campaignTypes } from "@/lib/campaigns";
import { draftPersonKey } from "@/lib/serving-teams";

/** Step 1 before a draft exists: picking a type creates the draft (one Idempotency-Key per visit, so a double click makes one) and opens step 2. */
export function StartCampaign({ tenantId, personId, chosen = null }: { tenantId: string; personId?: string; chosen?: typeof campaignTypes[number] | null }) {
  const t = useTranslations("CampaignWizard"), common = useTranslations("ComponentsAppShell"), request = useRequest(), router = useRouter();
  const key = useRef(`wizard-${crypto.randomUUID()}`), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function pick(type: typeof campaignTypes[number]) {
    if (busy) return;
    setBusy(true); setError("");
    const response = await request<DraftView>(`/api/workspaces/${tenantId}/campaigns/drafts`, { method: "POST", body: { type }, headers: { "Idempotency-Key": key.current } });
    if (!response.ok) { setBusy(false); setError(response.error); return; }
    if (personId) localStorage.setItem(draftPersonKey(response.data.id), personId);
    router.push(`/workspaces/${tenantId}/campaigns/drafts/${response.data.id}`);
  }
  const listHref = `/workspaces/${tenantId}/campaigns/drafts`, back = `/workspaces/${tenantId}/campaigns`;
  const menu = <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("page.more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-48"><DropdownMenuItem asChild className="min-h-11"><Link href={listHref}>{t("drafts")}</Link></DropdownMenuItem></DropdownMenuContent></DropdownMenu>;
  return <div className="mx-auto flex w-full min-w-0 max-w-[640px] flex-col gap-4 pb-8 lg:max-w-5xl" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="" data-project-start="">
    <div className="contents lg:hidden"><BuilderHeader title={t("newTitle")} savedNote="" backHref={back} menu={menu} /></div>
    <header className="flex items-center gap-4 max-lg:hidden">
      <PhoneRoundButton asChild label={common("phoneBack")}><Link href={back}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Link></PhoneRoundButton>
      <h1 className="min-w-0 flex-1 text-page-title font-semibold tracking-tight">{t("newTitle")}</h1>
      {menu}
    </header>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <h2 id="start-type" className="px-1 text-[26px] font-bold tracking-tight">{t("questions.type")}</h2>
    <TypeCards value={chosen} onPick={(type) => void pick(type)} disabled={busy} labelledBy="start-type" className="lg:grid-cols-4" />
  </div>;
}
