import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Waypoints } from "lucide-react";
import { ZodError } from "zod";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { listReferrals } from "@/server/church-referrals";
import { syntheticReferralsEnabled } from "@/server/church-referral-mode";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import type { ReferralPage } from "@/lib/church-referral-ui";
import { ReferChurchButton } from "@/components/church-referrals/refer-church-button";
import { ReferralInbox } from "@/components/church-referrals/referral-inbox";
import { ReferralSentList } from "@/components/church-referrals/referral-sent-list";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ChurchReferrals");
  return { title: t("title") };
}

type Query = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => typeof value === "string" ? value : undefined;

/**
 * HC-18 referrals under Connect: Received (current liaisons only) and Sent (referral staff). Both lists come from the referral functions, which decide
 * who sees what; a person who is neither gets a not-found page, as the routes answer. Off unless synthetic referrals are on (never in production).
 */
export default async function ReferralsPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<Query> }) {
  if (!syntheticReferralsEnabled()) notFound();
  const t = await getTranslations("ChurchReferrals");
  const session = await pageSession(), { tenantId } = await params, query = await searchParams;
  if (!uuidInput.safeParse(tenantId).success) notFound();
  const db = getDb();
  const page = async (side: "inbox" | "outbox", prefix: "in" | "out"): Promise<ReferralPage | null> => {
    const before = one(query[`${prefix}Before`]), id = one(query[`${prefix}Id`]);
    const ask = (cursor?: { before?: string; id?: string }) => listReferrals(db, session.user.id, tenantId, side, cursor) as Promise<ReferralPage>;
    return ask(before || id ? { before, id } : undefined)
      .catch((error: unknown) => { if (error instanceof ZodError) return ask(); throw error; }) // a malformed cursor starts over
      .catch((error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
  };
  const [inbox, outbox] = await Promise.all([page("inbox", "in"), page("outbox", "out")]);
  if (!inbox && !outbox) notFound();
  const base = `/workspaces/${tenantId}/connect/referrals`;
  const more = (prefix: "in" | "out", next: ReferralPage["next"], label: string) => next
    ? <nav aria-label={label} className="flex justify-end"><Button asChild variant="outline" size="responsive"><Link href={`${base}?${new URLSearchParams({ [`${prefix}Before`]: next.before, [`${prefix}Id`]: next.id })}`}>{t("nextPage")}</Link></Button></nav>
    : undefined;
  return <div className="space-y-6" data-referrals-page="">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground"><Waypoints className="size-3.5" aria-hidden="true" />{t("area")}</div>
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1></div>
      {outbox && <ReferChurchButton tenantId={tenantId} />}
    </div>
    {inbox && <section aria-labelledby="referrals-received" className="space-y-3" data-referrals-received="">
      <h2 id="referrals-received" className="text-base font-semibold">{t("inbox.title")}</h2>
      <ReferralInbox tenantId={tenantId} items={inbox.items} />
      {more("in", inbox.next, t("inbox.pages"))}
    </section>}
    {outbox && <section aria-labelledby="referrals-sent" className="space-y-3" data-referrals-sent="">
      <h2 id="referrals-sent" className="text-base font-semibold">{t("sent.title")}</h2>
      <ReferralSentList tenantId={tenantId} items={outbox.items} pagination={more("out", outbox.next, t("sent.pages"))} />
    </section>}
  </div>;
}
