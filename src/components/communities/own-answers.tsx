/** Derived from Shadcn UI Kit item list-block4 (premium), registry retrieved 2026-12-11, approved 2026-11-27 (Harvest Mobile M20, reused 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { goUp } from "@/lib/go-up";

export type OwnAnswer = { id: string; label: string | null; value: string | string[] };

/**
 * The member's own join answers, read only: the kit's divided description list in one card, the question over the answer (a checkbox answer as a
 * comma list). On phones a full screen with the round back button; wide screens keep a back link.
 */
export function OwnAnswers({ slug, answers }: { slug: string; answers: readonly OwnAnswer[] }) {
  const t = useTranslations("CommunityExtras"), router = useRouter(), back = `/communities/${encodeURIComponent(slug)}/forum`;
  return <section className="mx-auto w-full max-w-3xl min-w-0 space-y-4 p-4 max-lg:pt-0 lg:p-6" aria-labelledby="answers-title" data-phone-fullscreen="" data-own-answers="">
    <div className="phone-header-curve phone-header-pin -mx-4 lg:hidden"><PhoneDetailHeader title={t("answersTitle")} backLabel={t("answersBack")} onBack={() => goUp(router, back)} /></div>
    <Button asChild variant="outline" className="max-lg:hidden"><Link href={back} prefetch={false}><ArrowLeft aria-hidden="true" />{t("answersBack")}</Link></Button>
    <h2 id="answers-title" className="text-xl font-semibold max-lg:sr-only">{t("answersTitle")}</h2>
    {answers.length === 0
      ? <EmptyState illustration="emptyList" size="compact" title={t("answersEmpty")} />
      : <Card className="w-full">
        <CardContent>
          <dl className="divide-y">
            {answers.map((answer) => (
              <div
                key={answer.id}
                className="grid gap-0.5 py-3 sm:grid-cols-3 sm:gap-4"
                data-own-answer={answer.id}
              >
                <dt className="text-muted-foreground text-sm [overflow-wrap:anywhere]">{answer.label ?? t("answersQuestion")}</dt>
                <dd className="flex min-h-7 items-center text-sm font-medium whitespace-pre-line [overflow-wrap:anywhere] sm:col-span-2">
                  {Array.isArray(answer.value) ? answer.value.join(", ") : answer.value}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>}
  </section>;
}
