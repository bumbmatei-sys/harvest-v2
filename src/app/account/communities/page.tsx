import Link from "next/link";
import { PageChips } from "@/components/shell/page-chips";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { myCommunities } from "@/server/community-joining";
import { myBans } from "@/server/community-moderation";
import { freeCreateOptions } from "@/server/free-create";
import { pageSession } from "@/server/page-session";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { JoinDialog } from "@/components/communities/join-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { memberInitials } from "@/lib/community-members";
import { ApplicationActions, DeclineInvite, pills } from "@/components/communities/application-actions";
import { AppealDialog } from "@/components/communities/appeal-dialog";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { defineStatusTones } from "@/lib/status-tone";
import { Button } from "@/components/ui/button";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { MyCommunitiesPhoneEmpty } from "@/components/communities/my-communities-phone";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { MyCommunitiesRows } from "@/components/communities/phone/my-communities-rows";
import { communityPhoneCached } from "@/server/community-phone-cache";
import { Search } from "lucide-react";
import { pageTitle } from "@/lib/page-title";

const hostedTone = defineStatusTones({ published: "success", draft: "neutral", archived: "pending" });
const appealTone = defineStatusTones({ open: "pending", approved: "success", declined: "neutral" });
export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("myCommunities") }; }

const shows = ["all", "joined", "invited", "pending", "hosted", "removed"] as const;
type Show = typeof shows[number];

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
  const sizes: Record<Exclude<Show, "all">, number> = { joined: joined.length, invited: invited.length, pending: applications.length, hosted: hosted.length, removed: removed.length };
  const nothing = !all.joined.length && !all.invited.length && !all.applications.length && !all.hosted.length && !bans.length;
  // On phones "All" shows a community once: one the person both joined and hosts is its joined row.
  const both = new Set(hosted.filter((c) => c.status === "published" && joined.some((item) => item.slug === c.slug)).map((c) => c.slug));
  const count = show === "all" ? Object.values(sizes).reduce((sum, size) => sum + size, 0) - both.size : sizes[show];
  const hostedRows = show === "all" ? hosted.filter((c) => !both.has(c.slug)) : hosted;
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
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "home", page: "yours", signedIn: true, name: session.user.name, returnTo: "/account/communities", title: personalAppGates().connect ? (await getTranslations("FreeShell"))("pageTitle.connect") : p("title"), create: await freeCreateOptions(getDb(), session.user.id) };
  // Invited and Applications: the community's picture, its name over one quiet line, then the buttons; they move under the name where a card is narrow.
  const request = (key: string, slug: string, name: string, line: string, action: React.ReactNode, extra?: React.ReactNode) => <li key={key} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0" data-request-row="">
    <Avatar aria-hidden="true" className="size-10 rounded-[10px] border"><AvatarImage src={`/communities/${encodeURIComponent(slug)}/picture`} alt="" className="object-cover" />
      <AvatarFallback className="rounded-[10px] text-xs font-semibold">{memberInitials(name)}</AvatarFallback></Avatar>
    <div className="min-w-0 flex-1 basis-32"><p className="font-medium break-words">{name}</p><p className="text-xs text-muted-foreground">{line}</p></div>
    {action}{extra}</li>;
  const brand = (await getTranslations("Invitations"))("personalBrand");
  // Desktop: the free app's rail with Communities current.
  return <DiscoverFrame signedIn tab="connect" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-4 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    {personalAppGates().connect && <PageChips pair="connect" current="communities" phone />}
    <div data-phone-shell="list" data-density="compact" data-unified-phone={phone.unified ? "" : undefined} className="[--phone-list-top:calc(env(safe-area-inset-top)+57px)]"><PhoneListHead className="space-y-6" data-my-communities="">
      <div className="flex flex-wrap items-center justify-between gap-3 max-lg:contents">
        <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{personalAppGates().connect ? (await getTranslations("FreeShell"))("pageTitle.connect") : t("title")}</h1>
        {personalAppGates().connect && <div className="ms-auto"><PageChips pair="connect" current="communities" /></div>}
        {!nothing && <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href="/discover" prefetch={false}>{t("discover")}</Link></Button>}
      </div>
      <form role="search" aria-label={p("search")} action="/account/communities" method="get" className="lg:hidden" {...phoneListSlot("lead")}>
        {show !== "all" && <input type="hidden" name="show" value={show} />}
        <InputGroup className="h-11 w-full rounded-[12px]"><InputGroupAddon><Search /></InputGroupAddon>
          <InputGroupInput type="search" name="q" defaultValue={q} maxLength={80} enterKeyHint="search" className="h-11" placeholder={p("searchPlaceholder")} aria-label={p("search")} /></InputGroup>
      </form>
      <div className="flex justify-end lg:hidden" {...phoneListSlot("actions")}><PhoneMoreSheet title={(await getTranslations("ComponentsAppShell"))("communities")} actions={[{ id: "discover", label: t("discover"), href: "/discover?type=community" }]} /></div>
      <div className="lg:hidden" {...phoneListSlot("chips")}><ChipRow label={p("chipsLabel")} labelHidden className="mx-0 px-0"
        chips={shows.filter((value) => value !== "removed" || bans.length > 0).map((value) => ({ id: value, label: p(`chips.${value}`), active: show === value, href: href(value) }))} /></div>
      {!nothing && count > 0 && <p data-phone-count className="pb-3 text-xs text-muted-foreground lg:hidden">{p("count", { count })}</p>}
      {count === 0 && <MyCommunitiesPhoneEmpty searched={!!q} />}
      {/* Phones: the reference's plain rows. A member count shows from 5 members, as in Discover; below that a community that is not listed says it is private. */}
      {(show === "all" || show === "joined") && joined.length > 0 && <MyCommunitiesRows label={t("joined")} rows={await Promise.all(joined.map(async (c) => {
        const members = (await communityPhoneCached(getDb(), session.user.id, c.slug).catch(() => null))?.memberCount ?? 0;
        return { slug: c.slug, name: c.name, line: c.archivedAt ? t("archived") : members >= 5 ? p("members", { count: members }) : p(c.visibility === "hidden" ? "privateCommunity" : c.visibility === "unlisted" ? "unlisted" : "community") };
      }))} />}
      {/* Hosted communities are rows like the rest; one that is not published has no page yet, so it opens its setup. */}
      {(show === "all" || show === "hosted") && hostedRows.length > 0 && <MyCommunitiesRows label={t("hosted")} rows={hostedRows.map((c) => ({ slug: c.slug, name: c.name, line: t(`status.${c.status}`),
        // Only a member has a page inside the community; for anyone else the row opens its setup.
        href: c.status === "published" && joined.some((item) => item.slug === c.slug) ? undefined : `/workspaces/${c.tenantId}/communities/${c.id}/edit` }))} />}
      {/* Nothing anywhere: desktop shows one empty state, not four empty boxes. */}
      {nothing ? <EmptyState illustration="emptyCommunity" className="max-lg:hidden" headingLevel={2} title={p("empty")}
        action={<Button asChild className="min-h-11"><Link href="/discover?type=community" prefetch={false}>{p("explore")}</Link></Button>} />
      : <div className="grid gap-6 lg:grid-cols-2">
        {section(t("joined"), t("joinedEmpty"), joined.map((c) => row(c.slug, c.name, c.archivedAt ? <StatusBadge tone="pending" label={t("archived")} /> : null,
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/communities/${c.slug}/forum`} prefetch={false} aria-label={t("openNamed", { name: c.name })}>{t("open")}</Link></Button>)), "max-lg:hidden")}
        {section(t("invited"), t("invitedEmpty"), invited.map((invite) => request(invite.inviteId, invite.slug, invite.name, t("expires", { date: new Date(invite.expiresAt) }),
          <div className={pills}><JoinDialog slug={invite.slug} name={invite.name} rules={invite.rulesList} rulesVersion={invite.rulesVersion} questions={invite.joinQuestions}
            questionsVersion={invite.questionsVersion} inviteId={invite.inviteId} signedIn signInHref="/sign-in?personal=1" action="accept" short={t("accept")} triggerClassName="rounded-full sm:w-28" />
            <DeclineInvite inviteId={invite.inviteId} name={invite.name} /></div>)), phoneHidden("invited"))}
        {section(t("pending"), t("pendingEmpty"), applications.map((application) => request(application.id, application.slug, application.name, t(`applicationStatus.${application.status}`),
          <ApplicationActions application={application} />,
          application.status === "info_requested" && application.infoRequest ? <p className="w-full text-sm break-words"><span className="font-medium">{t("askedFor")} </span>{application.infoRequest}</p> : undefined)), phoneHidden("pending"))}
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
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={`/workspaces/${c.tenantId}/communities/${c.id}/edit`} prefetch={false} aria-label={t("manageNamed", { name: c.name })}>{t("manage")}</Link></Button>)), "max-lg:hidden")}
      </div>}
    </PhoneListHead></div>
  </DiscoverFrame>;
}
