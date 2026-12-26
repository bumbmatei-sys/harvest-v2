/** The one invitation screen (docs/design/reference/public-pages, "Invitation to a ministry"): the calm cover, who invites, what the person may do, and one
 *  way on. Ministry and project invitations both draw it. Harvest-owned composition: the shared calm cover, Button and Spinner. No new kit code. */
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, X, type LucideIcon } from "lucide-react";

import { CalmCover } from "@/components/cards/calm-cover";
import { Illustration } from "@/components/illustration/illustration";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export const invitationCard = "overflow-hidden rounded-2xl bg-card shadow-soft";
export const invitationButton = "min-h-13 flex-1 rounded-full text-base";
export type InvitationLine = { Icon: LucideIcon; tone: string; title: string; text: string };

export function InvitationScreen({ state, words, loading = false, mark, heading, from, lines, note, body, actions, footnote }: {
  state: string; words: { back: string; close: string; loading: string }; loading?: boolean;
  /** The ministry's name, drawn as its initials once the invitation can be read. */ mark?: string; heading: string;
  from?: string; lines?: readonly InvitationLine[]; /** Under the lines: who the invitation is for. */ note?: string; /** Shown where there are no lines. */ body?: string;
  actions: React.ReactNode; footnote?: string;
}) {
  const router = useRouter();
  const initials = mark?.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]!.toLocaleUpperCase()).join("");
  return <main id="main-content" className="min-h-dvh bg-background lg:flex lg:items-center lg:justify-center lg:bg-[var(--hv-header)] lg:p-8">
    <div className="relative flex min-h-dvh w-full flex-col bg-background lg:min-h-0 lg:max-w-md lg:overflow-hidden lg:rounded-3xl lg:shadow-soft" data-invitation={state}>
      <div className="relative h-52 shrink-0 overflow-hidden">
        <CalmCover seed="invitation" variant="sea" className="absolute inset-0" />
        <div className="absolute inset-x-4 top-[calc(0.75rem+env(safe-area-inset-top))] flex justify-between">
          <Button type="button" variant="secondary" size="icon" data-round="" className="size-11 rounded-full bg-card shadow-soft" aria-label={words.back} onClick={() => window.history.length > 1 ? router.back() : router.push("/")}><ChevronLeft aria-hidden="true" /></Button>
          <Button asChild variant="secondary" size="icon" data-round="" className="size-11 rounded-full bg-card shadow-soft"><Link href="/" prefetch={false} aria-label={words.close}><X aria-hidden="true" /></Link></Button>
        </div>
      </div>
      <div className="relative -mt-7 flex flex-1 flex-col rounded-t-3xl bg-background px-5 pb-[calc(1rem+env(safe-area-inset-bottom))]" aria-live="polite">
        {initials && <span aria-hidden="true" className="mx-auto -mt-10 flex size-24 items-center justify-center rounded-full border-4 border-background bg-primary text-3xl font-bold text-primary-foreground">{initials}</span>}
        {loading ? <div className="flex flex-1 items-center justify-center py-16" role="status" aria-label={words.loading}><Spinner className="size-6" /></div> : <>
          {state === "closed" && <div className="mt-auto flex justify-center pt-6"><Illustration name="notFound" /></div>}
          <h1 className={`text-center text-2xl font-bold tracking-tight text-balance break-words ${lines || state === "closed" ? "mt-4" : "mt-12"}`}>{heading}</h1>
          {lines ? <>
            {from && <p className="mt-2 text-center text-muted-foreground">{from}</p>}
            <ul className={`${invitationCard} mt-5 divide-y px-4`}>{lines.map(({ Icon, tone, title, text }) => <li key={title} className="flex items-center gap-3 py-3.5">
              <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--hv-tile-fg)] ${tone}`}><Icon className="size-5" /></span>
              <span className="min-w-0"><span className="block text-sm font-semibold break-words">{title}</span><span className="block text-xs text-muted-foreground">{text}</span></span>
            </li>)}</ul>
            {note && <p className="mt-4 text-center text-sm break-words text-muted-foreground" data-invitation-for="">{note}</p>}
          </> : <p className="mt-2 text-center break-words text-muted-foreground">{body}</p>}
          <div className="mt-auto flex flex-wrap gap-3 pt-8">{actions}</div>
          {footnote && <p className="pt-3 text-center text-xs break-words text-muted-foreground">{footnote}</p>}
        </>}
      </div>
    </div>
  </main>;
}
