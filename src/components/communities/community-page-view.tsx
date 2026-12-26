import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { PreviewCard } from "@/components/builder/preview-card";
import { CalmCover } from "@/components/cards/calm-cover";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { CommunityField } from "@/lib/editor-preview";
import { cn } from "@/lib/utils";
import { firstCharacter } from "@/lib/initials";

/** `picture`: the community picture's image address (public page: its signed-redirect route), or null/absent for its first letter.
 *  `coverUrl`: the uploaded cover's image address; without it the community has the calm landscape made from its address. */
export type CommunityPageViewData = { slug: string; name: string; tagline: string | null; description: string | null; rulesList: string[]; hostName: string;
  joining: "open" | "apply" | "invite"; picture?: string | null; coverUrl?: string | null };

/**
 * The community landing, as plain data plus the join control. One render path for the public page (which passes the published community
 * and the real join dialog) and the editor's live preview (which passes the draft and an inert button), so the two cannot drift. No data
 * fetching and no behaviour live here. With `preview` the elements carry `data-preview-field` markers (for click-to-field) and the rules
 * are shown open. `framed` draws it as the editor's computer card; without it the sheet is the whole page.
 */
export function CommunityPageView({ data, join, preview = false, framed = false, className }: { data: CommunityPageViewData; join: ReactNode; preview?: boolean; framed?: boolean; className?: string }) {
  const t = useTranslations("CommunityPage");
  const mark = (field: CommunityField) => preview ? { "data-preview-field": field } : {};
  const Title = preview ? "p" : "h1";
  const cover = <div className={cn("h-44 overflow-hidden", !framed && "rounded-[18px]")}>
    {/* eslint-disable-next-line @next/next/no-img-element -- a signed address on Harvest's own file route */}
    {data.coverUrl ? <img src={data.coverUrl} alt="" className="size-full object-cover" data-community-cover="" /> : <CalmCover seed={data.slug} />}</div>;
  return <PreviewCard framed={framed} data-community-page="" cover={cover} chip={t("free")} className={className}>
    {/* The community picture in the phone Home tile's rounded square (Shadcn UI Kit avatar5, approved 2026-12-03); the first letter without one, as in the editor. */}
    <Avatar aria-hidden="true" className="-mt-14 size-16 rounded-[18px] border-4 border-background">
      {data.picture && <AvatarImage src={data.picture} alt="" className="object-cover" data-community-picture />}
      <AvatarFallback className="rounded-[14px] bg-primary text-lg font-semibold text-primary-foreground">{firstCharacter(data.name.trim()).toUpperCase()}</AvatarFallback>
    </Avatar>
    <Title {...mark("name")} className="text-2xl font-bold tracking-tight break-words">{data.name}</Title>
    {data.tagline && <p {...mark("tagline")} className="-mt-2 text-muted-foreground break-words">{data.tagline}</p>}
    <div className="flex min-w-0 items-center gap-2">
      <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{data.hostName.slice(0, 1)}</span>
      <span className="truncate text-sm font-semibold">{data.hostName}</span>
    </div>
    {data.joining !== "invite" && <p {...mark("admission")} className="text-sm text-muted-foreground" data-community-joining={data.joining}>{t(`who.${data.joining}`)}</p>}
    {data.description && <p {...mark("description")} className="whitespace-pre-line text-sm break-words">{data.description}</p>}
    {data.rulesList.length > 0 && <details {...mark("rules")} open={preview ? true : undefined} className="group rounded-[18px] border border-border bg-card px-4 shadow-soft">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-medium">{t("rules")}<ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 rtl:rotate-180" /></summary>
      <ol className="list-decimal space-y-1 pb-4 pl-5 text-sm">{data.rulesList.map((rule, i) => <li key={i} className="break-words">{rule}</li>)}</ol>
    </details>}
    <div {...mark("admission")} className="pt-1 pb-4 text-center text-sm text-muted-foreground [&_a]:h-12 [&_a]:w-full [&_a]:rounded-full [&_button]:h-12 [&_button]:w-full [&_button]:rounded-full" data-community-join="">{join}</div>
  </PreviewCard>;
}
