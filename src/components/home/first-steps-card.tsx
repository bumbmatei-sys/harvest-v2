/* Built from the installed shadcn Card, Progress, Item and DropdownMenu (no kit code); the look follows the founder's first-day drawing. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Circle, Ellipsis, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Progress } from "@/components/ui/progress";
import { useRequest } from "@/hooks/use-request";
import type { StepId } from "@/lib/first-steps";
import { notify } from "@/lib/toast";

/** The next step, large, with one button, and the short list. The ministry itself is the first, done. ••• hides it for the ministry; Settings brings it back. */
export function FirstStepsCard({ tenantId, steps }: { tenantId: string; steps: { id: StepId; done: boolean; href: string }[] }) {
  const t = useTranslations("FirstSteps"), request = useRequest(), [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const next = steps.find((step) => !step.done)!, done = steps.filter((step) => step.done).length + 1, total = steps.length + 1;
  async function hide() {
    setHidden(true);
    const result = await request(`/api/workspaces/${tenantId}/first-steps`, { method: "PUT", body: { hidden: true } });
    if (!result.ok) { setHidden(false); notify.error(result.error); }
  }
  return <div className="space-y-3" data-first-steps="">
    <Card className="shadow-soft"><CardContent className="flex items-center justify-between gap-3">
      <div className="min-w-0"><p className="font-semibold">{t(`steps.${next.id}.title`)}</p><p className="text-sm text-muted-foreground">{t("next")}</p></div>
      <Button asChild className="min-h-11 shrink-0 rounded-full px-5"><Link href={next.href} prefetch={false} data-first-step-start="">{t("start")}</Link></Button>
    </CardContent></Card>
    <Card className="gap-3 shadow-soft">
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">{t("title")}</h2></CardTitle>
        <CardAction className="flex items-center gap-1">
          <span className="text-sm text-muted-foreground tabular-nums">{t("count", { done, total })}</span>
          <DropdownMenu modal={false}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("more")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => void hide()}><EyeOff aria-hidden="true" />{t("hide")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-2">
        <Progress value={(done / total) * 100} aria-label={t("count", { done, total })} />
        <ItemGroup>
          <Row done title={t("ministry")} />
          {steps.map((step) => <Row key={step.id} done={step.done} title={t(`steps.${step.id}.title`)} hint={t(`steps.${step.id}.hint`)} href={step.done ? undefined : step.href} id={step.id} />)}
        </ItemGroup>
      </CardContent>
    </Card>
  </div>;
}

function Row({ done, title, hint, href, id }: { done?: boolean; title: string; hint?: string; href?: string; id?: StepId }) {
  const t = useTranslations("FirstSteps");
  const body = <>
    <ItemMedia>{done ? <span className="grid size-7 place-items-center rounded-full bg-success text-primary-foreground"><Check aria-hidden="true" className="size-4" /><span className="sr-only">{t("done")}</span></span>
      : <Circle aria-hidden="true" className="size-7 text-muted-foreground" />}</ItemMedia>
    <ItemContent><ItemTitle className={done ? "text-muted-foreground" : undefined}>{title}</ItemTitle>{!done && hint && <ItemDescription>{hint}</ItemDescription>}</ItemContent>
    {href && <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />}
  </>;
  return <div role="listitem" data-first-step={id} data-done={done || undefined}>
    <Item asChild={Boolean(href)} size="sm" className="min-h-11 px-0">{href ? <Link href={href} prefetch={false}>{body}</Link> : body}</Item>
  </div>;
}
