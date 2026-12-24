/** Harvest-owned. Layout: the founder's harvest-mobile prototype (`publishScreen`); the draft cards are PhoneDraftList (PhonePostCard, social-media-post2); notes in docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useState } from "react";
import { FilePenLine, PencilLine } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { PlatformLogo } from "@/components/social/platform-logo";
import { PhoneDraftList } from "@/components/social/phone/phone-draft-list";
import { PhoneEmpty, PhoneSectionHead } from "@/components/social/phone/phone-queue";
import { PhoneScheduleMenu } from "@/components/social/phone/phone-schedule-menu";
import type { ConnectionView, DraftSummary, Schedule } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";

/**
 * The Publish page on phones, as the founder's prototype: the start card (the prompt and New post open the composer with the chosen schedule;
 * the marks are the first three connected accounts), then "Pick up a draft" with the three latest drafts; See all shows the rest in place (Show less folds them).
 */
export function PhonePublish({ tenantId, zone, schedules, schedule, onSchedule, onNewSchedule, onManage, connections, drafts, newPostHref }: {
  tenantId: string; zone: string; schedules: readonly Schedule[]; schedule: string; onSchedule: (id: string) => void; onNewSchedule: () => void; onManage: () => void;
  connections: readonly ConnectionView[]; drafts: readonly DraftSummary[]; newPostHref: string;
}) {
  const t = useTranslations("SocialPhone.publish"), p = useTranslations("SocialPublish.planner");
  const [all, setAll] = useState(false);
  return <div className="flex min-w-0 flex-col gap-6" data-testid="phone-publish">
    <h1 className="sr-only">{t("title")}</h1>
    <div className="bg-card flex flex-col gap-4 rounded-2xl border p-4">
      <Link href={newPostHref} prefetch={false} className="text-muted-foreground flex min-h-11 items-center gap-3 rounded-md text-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-testid="publish-prompt">
        <PencilLine className="size-6 shrink-0" aria-hidden="true" />{t("prompt")}
      </Link>
      <div className="flex items-center gap-3">
        <PhoneScheduleMenu className="min-w-0 flex-1" schedules={schedules} value={schedule} onChange={onSchedule} onNew={onNewSchedule} onManage={onManage} />
        {connections.length > 0 && <span className="text-muted-foreground flex shrink-0 items-center gap-2.5" data-testid="publish-accounts">
          {connections.slice(0, 3).map((connection) => <span key={connection.id} className="inline-flex"><PlatformLogo colored platform={connection.platform} className="size-[18px]" />
            <span className="sr-only">{connection.displayName ?? platformLabels[connection.platform]}</span></span>)}
        </span>}
        <Button asChild size="responsive" className="h-11 shrink-0 rounded-full px-5 text-base"><Link href={newPostHref} prefetch={false} data-testid="publish-new-post">{p("newPost")}</Link></Button>
      </div>
    </div>
    <section className="flex flex-col gap-3" aria-label={t("drafts")}>
      <PhoneSectionHead title={t("drafts")} action={drafts.length > 0 ? { label: all ? t("showLess") : t("seeAll"), onClick: () => setAll(!all), testId: "publish-see-all" } : undefined} />
      {drafts.length === 0 ? <PhoneEmpty testId="publish-drafts-empty" icon={FilePenLine} title={t("emptyTitle")} body={t("emptyBody")} action={t("write")} href={newPostHref} />
        : <PhoneDraftList tenantId={tenantId} drafts={drafts} connections={connections} zone={zone} limit={all ? undefined : 3} />}
    </section>
  </div>;
}
