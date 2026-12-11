/** Derived from Shadcn UI Kit item chat-ui4 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6), reuse approved 2026-12-10 (HC-18 referral screens). Visual reference only; local changes: docs/ui-sources.md. */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Building2, Mail, NotebookText, Phone, SearchX, UserRound } from "lucide-react";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { readReferral } from "@/server/church-referrals";
import { syntheticReferralsEnabled } from "@/server/church-referral-mode";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { churchLabel, referralReference, referralTone, type ReferralDetail } from "@/lib/church-referral-ui";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { RecordBackLink, RecordGrid, RecordHeader } from "@/components/crm/record-layout";
import { ReferralActions } from "@/components/church-referrals/referral-actions";
import { ReferralTimeline } from "@/components/church-referrals/referral-timeline";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ChurchReferrals");
  return { title: t("detailTitle") };
}

/**
 * One received referral, for the current liaison only: opening it is the audited disclosure of the consented details. A declined, withdrawn, expired,
 * guessed or cross-ministry referral gets the same not-available state the route answers (404).
 */
export default async function ReferralPage({ params }: { params: Promise<{ tenantId: string; referralId: string }> }) {
  if (!syntheticReferralsEnabled()) notFound();
  const t = await getTranslations("ChurchReferrals");
  const session = await pageSession(), { tenantId, referralId } = await params;
  if (!uuidInput.safeParse(tenantId).success) notFound();
  const back = `/workspaces/${tenantId}/connect/referrals`;
  const found = uuidInput.safeParse(referralId).success ? await readReferral(getDb(), session.user.id, tenantId, referralId)
    .then((item) => item as ReferralDetail, (error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; }) : null;
  if (!found) return <EmptyState solid icon={SearchX} illustration="notFound" title={t("unavailable")} headingLevel={2}
    action={<Button asChild variant="outline" size="responsive"><Link href={back}>{t("backToReferrals")}</Link></Button>} />;
  // The sending church as the directory and church network show it now: its published public name, or the neutral label when it has none.
  const item = found, contact = item.payload.contact, from = churchLabel(item.counterpartName, t("unnamedChurch"));
  const row = (icon: React.ReactNode, label: string, value: React.ReactNode, attr?: string) => <div className="flex items-start justify-between gap-3 text-sm" data-referral-field={attr}>
    <dt className="flex shrink-0 items-center gap-2 text-muted-foreground">{icon}{label}</dt><dd className="min-w-0 text-right break-words">{value}</dd></div>;
  return <div className="space-y-4" data-referral-detail={item.id}>
    <RecordHeader back={<RecordBackLink href={back} label={t("backToReferrals")} />}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3"><h1 className="text-2xl font-semibold tracking-tight">{t("reference", { reference: referralReference(item.id) })}</h1>
        <StatusBadge tone={referralTone(item.state)} label={t(`states.${item.state}`)} dot /></div>
    </RecordHeader>
    <RecordGrid
      profile={<Card className="gap-3 shadow-soft"><CardHeader><CardTitle className="flex items-center gap-2 text-sm"><UserRound className="size-4 text-muted-foreground" aria-hidden="true" /><h2>{t("person")}</h2></CardTitle></CardHeader>
        <CardContent><dl className="space-y-3">
          {row(<UserRound className="size-4" aria-hidden="true" />, t("firstName"), item.payload.firstName, "firstName")}
          {row(contact.kind === "email" ? <Mail className="size-4" aria-hidden="true" /> : <Phone className="size-4" aria-hidden="true" />, t(contact.kind === "email" ? "email" : "phone"),
            <a className="inline-flex min-h-11 items-center underline-offset-4 hover:underline lg:min-h-0" href={contact.kind === "email" ? `mailto:${contact.value}` : `tel:${contact.value}`}>{contact.value}</a>, "contact")}
          {item.payload.note && row(<NotebookText className="size-4" aria-hidden="true" />, t("note"), <span className="whitespace-pre-wrap">{item.payload.note}</span>, "note")}
          {row(<Building2 className="size-4" aria-hidden="true" />, t("from"), from, "from")}
        </dl></CardContent></Card>}
      context={<Card className="gap-3 shadow-soft"><CardHeader><CardTitle className="text-sm"><h2>{t("actionsTitle")}</h2></CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">{t(item.responsibleTenant === tenantId ? "responsibleUsLine" : "responsibleSenderLine", { name: from })}</p>
          <ReferralActions tenantId={tenantId} id={item.id} state={item.state} version={item.version} sendingName={item.sendingName} layout="page" after={back} />
        </CardContent></Card>}
      history={<Card className="gap-3 shadow-soft"><CardHeader><CardTitle className="text-sm"><h2>{t("history.title")}</h2></CardTitle></CardHeader>
        <CardContent><ReferralTimeline referral={item} /></CardContent></Card>} />
  </div>;
}
