"use client";
/** Communities on phones (founder mockup): the heading, the subtitle and the "Your communities" card of rows (logo tile, name, members and products, chevron). */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Ic, Section } from "./ui";
import { Logo } from "./phone-chrome";

export function CommunitiesPhoneList({ communities }: { communities: { slug: string; name: string; members: number | null; products: number; picture: boolean }[] }) {
  const t = useTranslations("CommunityPhone.list");
  return <div className="cp lg:hidden" data-joined-cards="" style={{ background: "transparent" }}>
    <h2 className="cp-h1">{t("title")}</h2><p className="cp-p cp-sub">{t("subtitle")}</p>
    <Section title={t("yours")} />
    <div className="cp-card">{communities.map((community) => <Link key={community.slug} href={`/communities/${encodeURIComponent(community.slug)}/home`} prefetch={false} className="cp-item cp-btn">
      <Logo slug={community.slug} picture={community.picture} /><span className="cp-grow"><strong>{community.name}</strong>
        <small className="cp-small">{community.members === null ? t("products", { count: community.products }) : t("line", { members: community.members, products: community.products })}</small></span><Ic name="right" /></Link>)}</div>
  </div>;
}
