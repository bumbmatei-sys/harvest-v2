/* Built from the installed shadcn Card, Progress, Item and DropdownMenu and the shared CalmCover (no kit code); the look follows the founder's first-day drawing. Notes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Ellipsis, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CalmCover } from "@/components/cards/calm-cover";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Progress } from "@/components/ui/progress";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

export type CardStep = { id: string; title: string; hint: string; href: string; done: boolean };

/** The next step, large, with one button, and the short list. What brought the person here is the first, done. ••• hides it for the ministry; Settings brings it back. Ministry and personal Home. */
export function FirstStepsCard({ seed, variant, saveUrl, doneTitle, steps, goals, title }: { /** "Next steps" for the second list. */ title?: string; /** A ministry can change its goal; the personal card has none. */ goals?: { title: string; current: string | null; options: { id: string; label: string }[] }; seed: string; variant: "sea" | "dusk"; /** Where hiding is saved. */ saveUrl: string; doneTitle: string; steps: CardStep[] }) {
  const t = useTranslations("FirstSteps"), request = useRequest(), router = useRouter(), [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const next = steps.find((step) => !step.done)!, done = steps.filter((step) => step.done).length + 1, total = steps.length + 1;
  async function hide() {
    setHidden(true);
    const result = await request(saveUrl, { method: "PUT", body: { hidden: true } });
    // The page behind may show what the card was standing in for.
    if (result.ok) router.refresh(); else { setHidden(false); notify.error(result.error); }
  }
  async function choose(goal: string) {
    const result = await request(saveUrl, { method: "PUT", body: { goal } });
    if (result.ok) router.refresh(); else notify.error(result.error);
  }
  return <div className="space-y-3 max-lg:mb-1.5 lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-4 lg:space-y-0" data-first-steps="">
    <Card className="gap-0 overflow-hidden p-0 shadow-soft lg:flex lg:flex-col" data-next-step="">
      <div className="relative h-[132px] lg:h-auto lg:min-h-[132px] lg:flex-1"><CalmCover seed={seed} variant={variant} className="absolute inset-0" /></div>
      <CardContent className="flex items-center justify-between gap-3 px-4 py-3.5">
        <div className="min-w-0"><p className="text-[17px] font-semibold tracking-tight">{next.title}</p><p className="text-sm text-muted-foreground">{t("next")}</p></div>
        <Button asChild data-round="" className="h-11 shrink-0 rounded-full px-6 text-[15px] font-semibold"><Link href={next.href} prefetch={false} data-first-step-start="">{t("start")}</Link></Button>
      </CardContent>
    </Card>
    <Card className="gap-0 py-3 shadow-soft"><CardContent className="px-4">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{title ?? t("title")}</h2>
        <div className="flex items-center gap-1">
          <span className="text-sm text-muted-foreground tabular-nums">{t("count", { done, total })}</span>
          <DropdownMenu modal={false}><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="-me-2 size-11 rounded-full" aria-label={t("more")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" sheetTitle={title ?? t("title")}>
              {goals && <><DropdownMenuLabel>{goals.title}</DropdownMenuLabel>
                {goals.options.map((option) => <DropdownMenuCheckboxItem key={option.id} checked={goals.current === option.id} onCheckedChange={() => { if (goals.current !== option.id) void choose(option.id); }} className="min-h-11">{option.label}</DropdownMenuCheckboxItem>)}
                <DropdownMenuSeparator /></>}
              <DropdownMenuItem className="min-h-11" onSelect={() => void hide()}><EyeOff aria-hidden="true" />{t("hide")}</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
        </div>
      </div>
      <Progress value={(done / total) * 100} aria-label={t("count", { done, total })} className="mb-1 [&>[data-slot=progress-indicator]]:rounded-full" />
      <ItemGroup className="gap-0 divide-y">
        <Row done title={doneTitle} />
        {steps.map((step) => <Row key={step.id} done={step.done} title={step.title} hint={step.hint} href={step.done ? undefined : step.href} id={step.id} />)}
      </ItemGroup>
    </CardContent></Card>
  </div>;
}

function Row({ done, title, hint, href, id }: { done?: boolean; title: string; hint?: string; href?: string; id?: string }) {
  const t = useTranslations("FirstSteps");
  const body = <>
    <ItemMedia>{done ? <span className="grid size-7 place-items-center rounded-full bg-success text-background"><Check aria-hidden="true" className="size-4" /><span className="sr-only">{t("done")}</span></span>
      : <span aria-hidden="true" className="block size-7 rounded-full border-[1.5px] border-muted-foreground/45" />}</ItemMedia>
    <ItemContent><ItemTitle className={done ? "text-muted-foreground" : undefined}>{title}</ItemTitle>{!done && hint && <ItemDescription>{hint}</ItemDescription>}</ItemContent>
    {href && <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />}
  </>;
  return <div role="listitem" data-first-step={id} data-done={done || undefined}>
    <Item asChild={Boolean(href)} size="sm" className="min-h-11 px-0">{href ? <Link href={href} prefetch={false}>{body}</Link> : body}</Item>
  </div>;
}
