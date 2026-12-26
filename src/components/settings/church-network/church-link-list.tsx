"use client";
import { useTranslations } from "next-intl";
import { Check, Church, Unlink, X } from "lucide-react";
import type { ChurchLink, LinkRole } from "@/lib/church-network-ui";
import { Button } from "@/components/ui/button";

export type LinkAction = "accept" | "decline" | "cancel" | "unlink";

/**
 * One group of church links (requests to answer, requests sent, or linked churches) as the Settings reference's group: a church tile, the name, what the link shares,
 * and the row's actions at the end. Nothing here sends anything.
 */
export function ChurchLinkList({ id, heading, links, roleOf, onAction }: {
  id: string; heading: string; links: readonly ChurchLink[]; roleOf: (link: ChurchLink) => LinkRole; onAction: (action: LinkAction, link: ChurchLink) => void;
}) {
  const t = useTranslations("ChurchNetworkSettings");
  if (links.length === 0) return null;
  return <section aria-labelledby={id} className="st-group" data-church-links={id}>
    <h2 id={id} className="st-group-title">{heading}</h2>
    <div className="st-card">
      {links.map((link) => {
        const role = roleOf(link), name = link.counterpartName ?? t("unnamed");
        return <div key={link.id} className="st-item" data-church-link={name}>
          <span className="st-tile"><Church aria-hidden="true" className="size-[18px]" /></span>
          <span className="st-grow"><span className="st-title">{name}</span><span className="st-detail">{t(`roles.${role}`)}</span></span>
          <span className="flex shrink-0 items-center gap-1">
            {role === "incoming" && <>
              <Button type="button" size="sm" className="min-h-11" onClick={() => onAction("accept", link)} aria-label={t("accept", { name })}><Check aria-hidden="true" />{t("acceptShort")}</Button>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("decline", { name })} onClick={() => onAction("decline", link)}><X aria-hidden="true" /></Button>
            </>}
            {role === "outgoing" && <>
              <span className="st-value max-sm:hidden">{t("pending")}</span>
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("cancel", { name })} onClick={() => onAction("cancel", link)}><X aria-hidden="true" /></Button>
            </>}
            {(role === "parent" || role === "child") &&
              <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("unlink", { name })} onClick={() => onAction("unlink", link)}><Unlink aria-hidden="true" /></Button>}
          </span>
        </div>;
      })}
    </div>
  </section>;
}
