import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { myCommunities } from "@/server/community-joining";
import { myBans } from "@/server/community-moderation";
import { pageSession } from "@/server/page-session";
import { PublicFrame } from "@/components/connect/public-frame";
import { JoinDialog } from "@/components/communities/join-dialog";
import { ApplicationActions } from "@/components/communities/application-actions";
import { AppealDialog } from "@/components/communities/appeal-dialog";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { defineStatusTones } from "@/lib/status-tone";
import { Button } from "@/components/ui/button";
import { Wheat } from "lucide-react";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const hostedTone = defineStatusTones({ published: "success", draft: "neutral", archived: "pending" });
const applicationTone = defineStatusTones({ pending: "pending", info_requested: "warning", declined: "danger" });
const appealTone = defineStatusTones({ open: "pending", approved: "success", declined: "neutral" });
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

// C06/C08: the person's communities — joined, invited (accepted here by invite id) and hosted.
export default async function MyCommunities() {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb(), t = await getTranslations("MyCommunities");
  const { joined, invited, applications, hosted } = await myCommunities(db, session.user.id), removed = await myBans(db, session.user.id);
  const section = (title: string, empty: string, items: React.ReactNode[]) => <Card>
    <CardHeader><CardTitle><h2 className="text-lg font-semibold">{title}</h2></CardTitle></CardHeader>
    <CardContent>{items.length ? <ul className="divide-y">{items}</ul> : <EmptyState size="compact" title={empty} />}</CardContent>
  </Card>;
  const row = (key: string, name: string, extra: React.ReactNode, action: React.ReactNode) => <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
    <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="font-medium break-words">{name}</span>{extra}</div><div className="w-full sm:w-auto">{action}</div></li>;
  // Phone (Harvest Mobile free app, default since 4 Dec 2026): the free app's top bar and dock on its Home tab, as on Discover and Coming soon.
  const phone: FreePhoneProps = { tab: "home", page: "yours", signedIn: true, name: session.user.name, returnTo: "/account/communities" };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const header = <>
    <p className="hidden items-center gap-2 text-base font-semibold lg:flex"><Wheat className="size-6 text-foreground" aria-hidden="true" />{brand}</p>
    <FreePhoneHeader {...phone} />
  </>;
  return <PublicFrame personal notice={false} header={header} headerClassName="max-lg:border-b-0 max-lg:[&>div]:flex-nowrap max-lg:[&>div]:px-3.5 max-lg:[&>div]:pt-2 max-lg:[&>div]:pb-3"
    mainClassName={`py-10 sm:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        <Button asChild variant="outline" className="min-h-11"><Link href="/discover" prefetch={false}>{t("discover")}</Link></Button>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {section(t("joined"), t("joinedEmpty"), joined.map((c) => row(c.slug, c.name, null,
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/communities/${c.slug}/forum`} prefetch={false}>{t("open")}</Link></Button>)))}
        {section(t("invited"), t("invitedEmpty"), invited.map((invite) => row(invite.inviteId, invite.name,
          <StatusBadge tone="pending" label={t("expires", { date: new Date(invite.expiresAt) })} />,
          <JoinDialog slug={invite.slug} name={invite.name} rules={invite.rulesList} rulesVersion={invite.rulesVersion} questions={invite.joinQuestions}
            questionsVersion={invite.questionsVersion} inviteId={invite.inviteId} signedIn signInHref="/sign-in?personal=1" action="accept" />)))}
        {section(t("pending"), t("pendingEmpty"), applications.map((application) => <li key={application.id} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium break-words">{application.name}</span>
            <StatusBadge tone={applicationTone(application.status)} label={t(`applicationStatus.${application.status}`)} /></div>
          {application.status === "info_requested" && application.infoRequest && <p className="text-sm break-words"><span className="font-medium">{t("askedFor")} </span>{application.infoRequest}</p>}
          <ApplicationActions application={application} />
        </li>))}
        {removed.length > 0 && section(t("removed"), "", removed.map((c) => <li key={c.slug} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="font-medium break-words">{c.name}</span>
              {c.appeal ? <StatusBadge tone={appealTone(c.appeal.status)} label={t(`appealStatus.${c.appeal.status}`)} />
                : <StatusBadge tone="danger" label={t("removedBadge")} />}</div>
            {c.canAppeal && <AppealDialog slug={c.slug} name={c.name} />}
            {!c.banned && <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/communities/${c.slug}`} prefetch={false}>{t("rejoin")}</Link></Button>}
          </div>
          {c.appeal?.reply && <p className="text-sm break-words"><span className="font-medium">{t("hostReply")} </span>{c.appeal.reply}</p>}
        </li>))}
        {section(t("hosted"), t("hostedEmpty"), hosted.map((c) => row(c.id, c.name, <StatusBadge tone={hostedTone(c.status)} label={t(`status.${c.status}`)} />,
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/workspaces/${c.tenantId}/communities/${c.id}/edit`} prefetch={false}>{t("manage")}</Link></Button>)))}
      </div>
    </div>
  </PublicFrame>;
}
