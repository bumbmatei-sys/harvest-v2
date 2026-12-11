import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { myCommunities } from "@/server/community-joining";
import { myBans } from "@/server/community-moderation";
import { pageSession } from "@/server/page-session";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { JoinDialog } from "@/components/communities/join-dialog";
import { ApplicationActions } from "@/components/communities/application-actions";
import { AppealDialog } from "@/components/communities/appeal-dialog";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { defineStatusTones } from "@/lib/status-tone";
import { Button } from "@/components/ui/button";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { JoinedCommunityCard, MyCommunitiesPhoneEmpty, type JoinedCommunity } from "@/components/communities/my-communities-phone";
import { chatState, communityChatEnabled } from "@/server/community-chat";
import { chatUnreadTotal } from "@/lib/chat-view";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";

const hostedTone = defineStatusTones({ published: "success", draft: "neutral", archived: "pending" });
const applicationTone = defineStatusTones({ pending: "pending", info_requested: "warning", declined: "danger" });
const appealTone = defineStatusTones({ open: "pending", approved: "success", declined: "neutral" });
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

const shows = ["all", "joined", "invited", "pending", "hosted", "removed"] as const;
type Show = typeof shows[number];

/** The chat's unread figures for one joined community from the existing chat state read, or null when its chat is off or not open to the person. */
async function chatFigures(db: ReturnType<typeof getDb>, userId: string, slug: string): Promise<JoinedCommunity["chat"]> {
  if (!communityChatEnabled()) return null;
  try {
    const state = await chatState(db, userId, slug);
    return "channels" in state && Array.isArray(state.channels) ? { unread: chatUnreadTotal(state.channels), messages: state.dm?.unreadConversations ?? 0 } : null;
  } catch { return null; }
}

// C06/C08: the person's communities — joined, invited (accepted here by invite id) and hosted.
// Phones (Harvest Mobile M13, founder approval 11 Dec 2026): Home > Communities > Yours as a phone list (search, chips, count), joined communities as
// Eden 26 cover cards with Chat and Messages and their unread counts. Desktop is unchanged.
export default async function MyCommunities({ searchParams }: { searchParams: Promise<{ q?: string | string[]; show?: string | string[] }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb(), t = await getTranslations("MyCommunities"), query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "", show: Show = shows.find((value) => value === query.show) ?? "all";
  const match = (name: string) => !q || name.toLocaleLowerCase().includes(q.toLocaleLowerCase());
  const all = await myCommunities(db, session.user.id), bans = await myBans(db, session.user.id);
  const joined = all.joined.filter((c) => match(c.name)), invited = all.invited.filter((c) => match(c.name)), applications = all.applications.filter((c) => match(c.name));
  const hosted = all.hosted.filter((c) => match(c.name)), removed = bans.filter((c) => match(c.name));
  const chats = await Promise.all(joined.map((c) => chatFigures(db, session.user.id, c.slug)));
  const sizes: Record<Exclude<Show, "all">, number> = { joined: joined.length, invited: invited.length, pending: applications.length, hosted: hosted.length, removed: removed.length };
  const count = show === "all" ? Object.values(sizes).reduce((sum, size) => sum + size, 0) : sizes[show];
  // On phones a section shows when it has something and All or its chip is chosen (an empty list shows the one empty state); desktop always shows every section.
  const phoneHidden = (id: Exclude<Show, "all">) => (sizes[id] === 0 || (show !== "all" && show !== id)) && "max-lg:hidden";
  const href = (value: Show) => { const search = new URLSearchParams(); if (q) search.set("q", q); if (value !== "all") search.set("show", value); return `/account/communities${search.size ? `?${search}` : ""}`; };
  const p = await getTranslations("MyCommunities.phone");
  const section = (title: string, empty: string, items: React.ReactNode[], className?: string | false) => <Card className={cn(className)}>
    <CardHeader><CardTitle><h2 className="text-lg font-semibold">{title}</h2></CardTitle></CardHeader>
    <CardContent>{items.length ? <ul className="divide-y">{items}</ul> : <EmptyState size="compact" title={empty} />}</CardContent>
  </Card>;
  const row = (key: string, name: string, extra: React.ReactNode, action: React.ReactNode) => <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
    <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="font-medium break-words">{name}</span>{extra}</div><div className="w-full sm:w-auto">{action}</div></li>;
  // Phone (Harvest Mobile free app, default since 4 Dec 2026): the free app's top bar and dock on its Home tab, as on Discover and Coming soon.
  const phone: FreePhoneProps = { tab: "home", page: "yours", signedIn: true, name: session.user.name, returnTo: "/account/communities" };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  // Desktop: the free app's rail with Communities current.
  return <DiscoverFrame signedIn tab="communities" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName="max-lg:border-b-0 max-lg:[&>div]:flex-nowrap max-lg:[&>div]:px-3.5 max-lg:[&>div]:pt-2 max-lg:[&>div]:pb-3"
    mainClassName={`pt-4 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div data-phone-shell="list" data-density="compact"><PhoneListHead className="space-y-6" data-my-communities="">
      <div className="flex flex-wrap items-center justify-between gap-3 max-lg:contents">
        <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
        <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href="/discover" prefetch={false}>{t("discover")}</Link></Button>
      </div>
      <form role="search" aria-label={p("search")} action="/account/communities" method="get" className="lg:hidden" {...phoneListSlot("lead")}>
        {show !== "all" && <input type="hidden" name="show" value={show} />}
        <InputGroup className="min-h-11 w-full"><InputGroupAddon><Search /></InputGroupAddon>
          <InputGroupInput type="search" name="q" defaultValue={q} maxLength={80} enterKeyHint="search" className="min-h-11" placeholder={p("search")} aria-label={p("search")} /></InputGroup>
      </form>
      <div className="lg:hidden" {...phoneListSlot("chips")}><ChipRow label={p("chipsLabel")} labelHidden className="mx-0 px-0"
        chips={shows.filter((value) => value !== "removed" || bans.length > 0).map((value) => ({ id: value, label: p(`chips.${value}`), active: show === value, href: href(value) }))} /></div>
      <p data-phone-count className="text-sm text-muted-foreground lg:hidden" {...phoneListSlot("count")}>{p("count", { count })}</p>
      {count === 0 && <MyCommunitiesPhoneEmpty searched={!!q} />}
      {(show === "all" || show === "joined") && joined.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:hidden" data-joined-cards="">
        {joined.map((c, index) => <JoinedCommunityCard key={c.slug} community={{ ...c, chat: chats[index] }} />)}
      </div>}
      <div className="grid gap-6 lg:grid-cols-2">
        {section(t("joined"), t("joinedEmpty"), joined.map((c) => row(c.slug, c.name, null,
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/communities/${c.slug}/forum`} prefetch={false}>{t("open")}</Link></Button>)), "max-lg:hidden")}
        {section(t("invited"), t("invitedEmpty"), invited.map((invite) => row(invite.inviteId, invite.name,
          <StatusBadge tone="pending" label={t("expires", { date: new Date(invite.expiresAt) })} />,
          <JoinDialog slug={invite.slug} name={invite.name} rules={invite.rulesList} rulesVersion={invite.rulesVersion} questions={invite.joinQuestions}
            questionsVersion={invite.questionsVersion} inviteId={invite.inviteId} signedIn signInHref="/sign-in?personal=1" action="accept" />)), phoneHidden("invited"))}
        {section(t("pending"), t("pendingEmpty"), applications.map((application) => <li key={application.id} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center gap-2"><span className="font-medium break-words">{application.name}</span>
            <StatusBadge tone={applicationTone(application.status)} label={t(`applicationStatus.${application.status}`)} /></div>
          {application.status === "info_requested" && application.infoRequest && <p className="text-sm break-words"><span className="font-medium">{t("askedFor")} </span>{application.infoRequest}</p>}
          <ApplicationActions application={application} />
        </li>), phoneHidden("pending"))}
        {removed.length > 0 && section(t("removed"), "", removed.map((c) => <li key={c.slug} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="font-medium break-words">{c.name}</span>
              {c.appeal ? <StatusBadge tone={appealTone(c.appeal.status)} label={t(`appealStatus.${c.appeal.status}`)} />
                : <StatusBadge tone="danger" label={t("removedBadge")} />}</div>
            {c.canAppeal && <AppealDialog slug={c.slug} name={c.name} />}
            {!c.banned && <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/communities/${c.slug}`} prefetch={false}>{t("rejoin")}</Link></Button>}
          </div>
          {c.appeal?.reply && <p className="text-sm break-words"><span className="font-medium">{t("hostReply")} </span>{c.appeal.reply}</p>}
        </li>), phoneHidden("removed"))}
        {section(t("hosted"), t("hostedEmpty"), hosted.map((c) => row(c.id, c.name, <StatusBadge tone={hostedTone(c.status)} label={t(`status.${c.status}`)} />,
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/workspaces/${c.tenantId}/communities/${c.id}/edit`} prefetch={false}>{t("manage")}</Link></Button>)), phoneHidden("hosted"))}
      </div>
    </PhoneListHead></div>
  </DiscoverFrame>;
}
