/** Harvest-owned, from the approved public page drawings (docs/design/reference/public-page): cover, round sheet, picture, name, marks and the main buttons. */
"use client";
/* eslint-disable @next/next/no-img-element -- signed redirects and object addresses, not optimisable */
import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Share } from "lucide-react";
import { CalmCover } from "@/components/cards/calm-cover";
import { NetworkMark } from "@/components/link-in-bio/bio-icons";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import type { BioView } from "@/lib/link-in-bio";
import { initialsOf } from "@/lib/public-ministry";
import { cn } from "@/lib/utils";

export function PageCover({ cover, seed, shareUrl, name }: { cover: string | null; seed: string; /** Set on the live page: a round button that shows the link. */ shareUrl?: string; name: string }) {
  const t = useTranslations("LinkInBio.public");
  const [open, setOpen] = useState(false);
  return <div className="relative h-52 w-full overflow-hidden @3xl:h-72 @3xl:rounded-b-[18px]" data-bio-cover={cover ? "image" : "gradient"}>
    {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <CalmCover seed={seed} crop="middle" />}
    {shareUrl && <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t("share")}
        className="absolute end-4 top-4 grid size-11 place-items-center rounded-full bg-background/90 text-foreground shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><Share className="size-5" aria-hidden="true" /></button>
      <ShareLinkDialog open={open} onOpenChange={setOpen} link={shareUrl} title={name} />
    </>}
  </div>;
}

export function PageHeader({ view, photo, preview, Title, children }: { view: BioView; photo: string | null; preview: boolean; Title: "h1" | "h2"; /** The main buttons. */ children?: ReactNode }) {
  const t = useTranslations("LinkInBio.public");
  const centre = view.photoAlign === "center";
  const inert = preview ? { tabIndex: -1, onClick: (event: React.MouseEvent) => event.preventDefault() } : {};
  return <div className={cn("flex flex-col gap-3", centre ? "items-center text-center" : "items-start text-left")}>
    <header className={cn("relative z-10 flex flex-col", view.showCover ? "-mt-12" : "pt-8", centre ? "items-center" : "items-start")} data-bio-align={view.photoAlign}>
      {photo ? <img src={photo} alt={t("photoAlt", { name: view.name })} className="size-24 shrink-0 rounded-full bg-muted object-cover ring-4 ring-background" data-bio-photo />
        : <span className="grid size-24 shrink-0 place-items-center rounded-full bg-primary text-2xl font-semibold text-primary-foreground ring-4 ring-background" aria-hidden="true" data-bio-initials>{initialsOf(view.name)}</span>}
      <Title className="mt-4 text-[27px] leading-tight font-bold tracking-tight break-words">{view.name}</Title>
      {view.bio && <p className="mt-1 break-words text-base text-muted-foreground" data-bio-line>{view.bio}</p>}
    </header>
    {view.socials.length > 0 && <ul className={cn("flex flex-wrap gap-2.5", centre && "justify-center")} data-bio-socials data-bio-icon-style={view.iconStyle}>{view.socials.map((social) => <li key={social.network}>
      <a href={social.url} target="_blank" rel="nofollow noopener noreferrer ugc" {...inert} aria-label={t("socialLabel", { name: view.name, network: t(`networks.${social.network}`) })}
        className="flex size-11 items-center justify-center rounded-full bg-card text-card-foreground shadow-soft outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <NetworkMark network={social.network} colored={view.iconStyle === "color"} /></a></li>)}</ul>}
    {children && <div className="mt-1 flex w-full gap-2.5 [&>*]:flex-1">{children}</div>}
  </div>;
}
