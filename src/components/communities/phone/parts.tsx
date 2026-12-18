/** Server-rendered pieces of the community phone screens (founder mockup): product art and cards, the date box, post cards, channel rows and the hero. Styles: community-phone.css. */
import type * as React from "react";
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

export function Hero({ slug, name, description, members, labels }: { slug: string; name: string; description: string | null; members: DirectoryMember[];
  labels: { joined: string; invite: string; members: string; membersSheet: string } }) {
  return <div className="cp-card" data-community-hero="">
    <div className="cp-cover" aria-hidden="true"><Landscape seed={slug} /></div>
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

/** The mockup's default cover (a landscape with sun, hills, pines and a path) until communities can upload their own; its palette follows the community's address. */
export function Landscape({ seed }: { seed: string }) {
  const palette = communityPhone.landscapes[[...seed].reduce((sum, char) => (sum + char.charCodeAt(0)) % 3, 0)], id = `sky-${seed}`;
  return <svg viewBox="0 0 360 142" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id={id} x2="0" y2="1"><stop stopColor={palette[0]} /><stop offset="1" stopColor={palette[1]} /></linearGradient></defs>
    <rect width="360" height="142" fill={`url(#${id})`} /><circle cx="252" cy="50" r="25" fill={communityPhone.landscapeDetail.sun} opacity=".92" />
    <g fill={communityPhone.landscapeDetail.cloud} opacity=".48"><path d="M25 42q10-14 23-6Q62 14 81 33q18-4 25 9Z" /><path d="M180 31q8-11 17-6 12-18 27 3l13 3Z" /></g>
    <path d="M0 94 48 62 81 80 128 46 163 75 188 63 223 85 277 53 310 81 360 64V142H0" fill={palette[2]} />
    <path d="M0 85Q80 66 163 104T360 83V142H0" fill={palette[3]} /><path d="M0 120Q78 85 155 108T360 92V142H0" fill={palette[4]} />
    <path d="M146 142q-9-16 32-27t28-17q35 9-8 21t-12 23" fill={communityPhone.landscapeDetail.path} opacity=".75" />
    <g fill={palette[4]}>{[12, 25, 42, 59, 75, 297, 315, 331, 346].map((x, i) => <path key={x} d={`M${x} 117v-${24 + (i % 3) * 10}l-9 18h5l-8 11h24l-8-11h5l-9-18Z`} />)}</g>
    <g stroke={communityPhone.landscapeDetail.birds} fill="none" strokeWidth="1.25"><path d="M133 27q5-5 10 0 5-5 10 0M155 37q4-4 8 0 4-4 8 0M113 36q3-3 6 0 3-3 6 0" /></g></svg>;
}
