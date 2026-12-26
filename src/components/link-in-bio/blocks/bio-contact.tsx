/** Derived from Shadcn UI Kit item contact9 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Link in bio rework). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Mail, MessageCircle, Phone, type LucideIcon } from "lucide-react";
import { telHref, whatsappHref } from "@/lib/link-in-bio";
import { CardRow, CardRows, RowIcon } from "@/components/cards/rows";

/** Contact: email, phone and WhatsApp as rows of the page's card (one per channel the owner filled in). */
export function BioContact({ email, phone, whatsapp, onOpen, inert }: { email: string; phone: string; whatsapp: string; onOpen?: (event: React.MouseEvent) => void; inert?: { tabIndex?: number } }) {
  const t = useTranslations("LinkInBio.public");
  const channels: { key: string; Icon: LucideIcon; label: string; value: string; href: string; external: boolean }[] = [
    ...(email ? [{ key: "email", Icon: Mail, label: t("contactEmail"), value: email, href: `mailto:${email}`, external: false }] : []),
    ...(phone ? [{ key: "phone", Icon: Phone, label: t("contactPhone"), value: phone, href: telHref(phone), external: false }] : []),
    ...(whatsapp ? [{ key: "whatsapp", Icon: MessageCircle, label: t("contactWhatsapp"), value: whatsapp, href: whatsappHref(whatsapp), external: true }] : []),
  ];
  return <section aria-label={t("contactLabel")} data-bio-contact>
    <CardRows>{channels.map(({ key, Icon, label, value, href, external }) => <CardRow key={key} level={3} lead={<RowIcon icon={Icon} tone={key === "email" ? "blue" : "green"} />} title={label} line={value}
      link={{ href, ...inert, onClick: onOpen, ...(external ? { target: "_blank", rel: "nofollow noopener noreferrer ugc" } : {}), ...{ "data-bio-contact-channel": key } }} />)}</CardRows>
  </section>;
}
