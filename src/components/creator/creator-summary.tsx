/** Derived from Shadcn UI Kit item profile-block1 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (public catalog screens). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Globe, Mail, MapPin, Phone, Share2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { creatorInitials, type CreatorProfileView } from "@/lib/creator-page";

/**
 * The summary card of a creator page (kit item profile-block1: a centred avatar, the name and one line, a three-figure strip and a linked contact list), with
 * the figures Harvest has for it: communities, courses and products. The kit's Pro badge, Message and Follow are left out (there is no follow concept);
 * Share takes the Follow button's place. From 1024px it is the card in the left column; on a phone the page's own header shows the person and the card
 * is just the figure strip, so the same markup serves both.
 */
export function CreatorSummary({ view, onShare }: { view: CreatorProfileView; onShare: () => void }) {
  const t = useTranslations("Creator");
  const stats = [{ id: "community", value: view.counts.community }, { id: "course", value: view.counts.course }, { id: "product", value: view.counts.product }] as const;
  const place = view.places[0]?.label;
  type Contact = { icon: typeof Globe; label: string; href?: string; external?: boolean };
  const contacts: Contact[] = [];
  if (view.website) contacts.push({ icon: Globe, label: new URL(view.website).hostname, href: view.website, external: true });
  if (view.email) contacts.push({ icon: Mail, label: view.email, href: `mailto:${view.email}` });
  if (view.phone) contacts.push({ icon: Phone, label: view.phone, href: `tel:${view.phone.replace(/[^+\d]/g, "")}` });
  if (place) contacts.push({ icon: MapPin, label: place });
  return <Card className="w-full max-lg:border-0 max-lg:bg-transparent max-lg:py-0 max-lg:shadow-none" data-creator-summary="">
    <CardHeader className="hidden justify-items-center gap-0 text-center lg:grid">
      <Avatar className="mb-3 size-16">
        {view.logo && <AvatarImage src={view.logo} alt="" />}
        <AvatarFallback>{creatorInitials(view.name)}</AvatarFallback>
      </Avatar>
      <p className="text-base font-semibold break-words">{view.name}</p>
      {view.line && <p className="text-xs text-muted-foreground break-words">{view.line}</p>}
    </CardHeader>
    <CardContent className="flex flex-col gap-4 max-lg:px-0">
      <dl className="grid grid-cols-3 divide-x rounded-lg border bg-card py-3 text-center" data-creator-stats="">
        {stats.map((stat) => <div key={stat.id} className="flex flex-col-reverse gap-0.5">
          <dt className="text-xs text-muted-foreground">{t(`stats.${stat.id}`)}</dt>
          <dd className="font-semibold tabular-nums">{stat.value}</dd>
        </div>)}
      </dl>
      {contacts.length > 0 && <ul className="hidden flex-col gap-2.5 text-sm lg:flex">
        {contacts.map((contact) => <li key={contact.label} className="flex items-center gap-3">
          <contact.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {contact.href
            ? <a href={contact.href} {...(contact.external ? { target: "_blank", rel: "nofollow noopener noreferrer ugc" } : {})} className={cn("min-w-0 truncate hover:underline")}>{contact.label}</a>
            : <span className="min-w-0 truncate">{contact.label}</span>}
        </li>)}
      </ul>}
    </CardContent>
    <CardFooter className="hidden lg:flex">
      <Button type="button" variant="outline" size="sm" className="w-full" onClick={onShare}><Share2 aria-hidden="true" />{t("share")}</Button>
    </CardFooter>
  </Card>;
}
