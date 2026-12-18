/** Server-rendered pieces of the community phone screens (founder mockup): product art and cards, the date box, post cards, channel rows and the hero. Styles: community-phone.css. */
import type * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { communityPhone } from "@/lib/theme-registry";
import { Ava, Ic, type IconName } from "./ui";
import { Logo, SheetButton } from "./phone-chrome";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { publicCoverSrc, publicPath } from "@/lib/catalog";
import type { ShelfItem } from "@/server/community-shelf";
import type { DirectoryMember } from "@/server/community-forum";

export const kindIcon: Record<ShelfItem["kind"], IconName> = { course: "course", download: "download" };
const pick = (id: string) => [...id].reduce((sum, char) => (sum + char.charCodeAt(0)) % 6, 0);

export function ProductArt({ item, size }: { item: ShelfItem; size?: "big" | "mini" }) {
  const tone = pick(item.id);
  return <div className={`cp-art${size ? ` cp-${size}` : ""}`} style={{ "--t-bg": communityPhone.tones[tone], "--t-dbg": communityPhone.tonesNight[tone] } as React.CSSProperties} data-art-tone={tone}>
    {item.hasCover ? <CatalogCover src={publicCoverSrc(item.slug)} kind={item.kind} className="size-full" /> : <span className="cp-artMark"><Ic name={kindIcon[item.kind]} /></span>}
    <span className="cp-artIcon"><Ic name={kindIcon[item.kind]} /></span>
  </div>;
}

export type ProductLabels = { kind: (kind: ShelfItem["kind"]) => string; included: string; meta: (item: ShelfItem) => string };
export function Price({ item, labels }: { item: ShelfItem; labels: ProductLabels }) {
  return item.paid ? <span className="cp-price">{item.priceLabel}</span> : <span className="cp-included">{labels.included}</span>;
}
export function ProductCard({ item, labels }: { item: ShelfItem; labels: ProductLabels }) {
  const progress = item.kind === "course" && item.lessonCount ? Math.round(((item.completedCount ?? 0) / item.lessonCount) * 100) : null;
  return <Link href={publicPath(item.kind, item.slug)} prefetch={false} className="cp-productCard" data-product-card="">
    <ProductArt item={item} />
    <div className="cp-inner">
      <div className="cp-between"><span className="cp-eyebrow">{labels.kind(item.kind)}</span><Price item={item} labels={labels} /></div>
      <h3 className="cp-h3">{item.title}</h3>
      <small className="cp-small">{labels.meta(item)}</small>
      {progress !== null && <div className="cp-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${progress}%` }} /></div>}
    </div>
  </Link>;
}

/** The date box: the month above the day, in the event's own time zone. */
export function DateBox({ startsAt, timeZone, locale }: { startsAt: string; timeZone: string; locale: string }) {
  const date = new Date(startsAt);
  const month = new Intl.DateTimeFormat(locale, { month: "short", timeZone }).format(date).replace(".", "").toUpperCase(), day = new Intl.DateTimeFormat(locale, { day: "2-digit", timeZone }).format(date);
  return <span className="cp-date" aria-hidden="true"><span>{month}</span>{day}</span>;
}

export function Hero({ slug, name, description, members, cover, labels }: { slug: string; name: string; description: string | null; members: DirectoryMember[]; /** The cover's file id, or null for the plain tone band. */ cover: string | null;
  labels: { joined: string; invite: string; members: string; membersSheet: string } }) {
  return <div className="cp-card" data-community-hero="">
    <div className="cp-cover" aria-hidden="true">{cover && <Image unoptimized src={`/communities/${encodeURIComponent(slug)}/cover?v=${cover}`} alt="" width={720} height={284} />}</div>
    <div className="cp-heroBody">
      <Logo slug={slug} hero />
      <span className="cp-memberStatus"><Ic name="check" />{labels.joined}</span>
      <h1 className="cp-h1">{name}</h1>
      {description && <p className="cp-p">{description}</p>}
      <div className="cp-between" style={description ? undefined : { marginTop: 15 }}>
        <SheetButton sheet="members" className="cp-btn cp-row cp-tap" aria-label={labels.membersSheet}>
          <span className="cp-stack">{members.slice(0, 4).map((member) => <Ava key={member.userId} id={member.userId} name={member.name} />)}</span><span className="cp-muted">{labels.members}</span>
        </SheetButton>
        <SheetButton sheet="invite" className="cp-btn cp-secondary"><Ic name="plus" />{labels.invite}</SheetButton>
      </div>
    </div>
  </div>;
}
