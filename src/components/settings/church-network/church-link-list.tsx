/** Derived from Shadcn UI Kit item list-block18 (premium), registry retrieved 2026-12-10, approved 2026-12-05 (ministry administration screens; reuse approved 10 Dec 2026 for the church network screens). Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Check, Unlink, X } from "lucide-react";
import type { ChurchLink, LinkRole } from "@/lib/church-network-ui";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";

export type LinkAction = "accept" | "decline" | "cancel" | "unlink";

/** One group of church links (requests to answer, requests sent, or linked churches) with the row actions for that group. Nothing here sends anything. */
export function ChurchLinkList({ id, heading, links, roleOf, onAction }: {
  id: string; heading: string; links: readonly ChurchLink[]; roleOf: (link: ChurchLink) => LinkRole; onAction: (action: LinkAction, link: ChurchLink) => void;
}) {
  const t = useTranslations("ChurchNetworkSettings");
  if (links.length === 0) return null;
  return <section aria-labelledby={id} className="space-y-2" data-church-links={id}>
    <h3 id={id} className="text-sm font-semibold">{heading}</h3>
    <ItemGroup className="gap-0 rounded-xl border px-4 has-data-[size=sm]:gap-0">
      {links.map((link) => {
        const role = roleOf(link), name = link.counterpartName ?? t("unnamed");
        return <Item key={link.id} role="listitem" size="sm" className="rounded-none border-x-0 border-t-0 border-b-border px-0 last:border-b-0" data-church-link={name}>
          <ItemMedia><Avatar className="border"><AvatarFallback className="uppercase">{name[0]}</AvatarFallback></Avatar></ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="max-w-full truncate">{name}</ItemTitle>
            <ItemDescription className="text-xs">{t(`roles.${role}`)}</ItemDescription>
          </ItemContent>
          <ItemActions className="gap-1">
            {role === "incoming" && <>
              <Button type="button" size="sm" className="max-lg:min-h-11" onClick={() => onAction("accept", link)} aria-label={t("accept", { name })}><Check aria-hidden="true" />{t("acceptShort")}</Button>
              <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("decline", { name })} onClick={() => onAction("decline", link)}><X aria-hidden="true" /></Button>
            </>}
            {role === "outgoing" && <>
              <Badge variant="outline" className="max-sm:hidden">{t("pending")}</Badge>
              <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("cancel", { name })} onClick={() => onAction("cancel", link)}><X aria-hidden="true" /></Button>
            </>}
            {(role === "parent" || role === "child") &&
              <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("unlink", { name })} onClick={() => onAction("unlink", link)}><Unlink aria-hidden="true" /></Button>}
          </ItemActions>
        </Item>;
      })}
    </ItemGroup>
  </section>;
}
