/** Harvest composition on the Settings form rows with link in bio's own network list and marks (NetworkMark); no kit code of its own. */
"use client";
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { NetworkMark } from "@/components/link-in-bio/bio-icons";
import { CardField, FieldCard } from "@/components/settings/field-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { draftKey, ministryPageLimits, type MinistryPageDraft } from "@/lib/ministry-page";
import type { BioNetwork } from "@/lib/link-in-bio";
import { socialChoices, socialNetworkOf, socialUrl, takesHandle } from "@/lib/social-link";

type Link = MinistryPageDraft["socialLinks"]["items"][number];
type Row = { key: string; label: string; network: BioNetwork; typed: string };

/**
 * The ministry's social links: each stored link has its own field; "Add link" asks for the network first, then only the handle or the address. An emptied
 * field is not saved. A value that is neither is said at the field and the stored links stay.
 */
export function SocialLinkRows({ items, onChange, onBlur, footer }: { items: Link[]; onChange: (items: Link[]) => void; onBlur: () => void; /** Under the fields, inside their card. */ footer?: React.ReactNode }) {
  const t = useTranslations("SettingsScreens.socialLinks"), networks = useTranslations("LinkInBio.networks");
  const [rows, setRows] = useState<Row[]>(() => items.map((link) => ({ key: link.key, label: link.label, network: socialNetworkOf(link), typed: link.url })));
  const [choosing, setChoosing] = useState(false), added = useRef<string | null>(null);
  const nameOf = (network: BioNetwork) => network === "website" ? t("other") : networks(network);
  const apply = (next: Row[]) => {
    setRows(next);
    onChange(next.filter((row) => row.typed.trim()).map((row) => ({ key: row.key, label: row.label, url: socialUrl(row.network, row.typed) ?? row.typed.trim() })));
  };
  const add = (network: BioNetwork) => {
    const key = draftKey();
    added.current = key;
    setRows([...rows, { key, label: nameOf(network), network, typed: "" }]);
    setChoosing(false);
  };
  return <div data-social-links="">
    {rows.length > 0 && <FieldCard title={t("title")}>
      {rows.map((row) => <CardField key={row.key} label={row.label}>{(id) => {
        const wrong = row.typed.trim() !== "" && socialUrl(row.network, row.typed) === null;
        return <><div className="flex items-center gap-2"><NetworkMark network={row.network} />
          <Input id={id} dir="ltr" autoCapitalize="off" autoComplete="off" spellCheck={false} value={row.typed} maxLength={ministryPageLimits.website} ref={(node) => { if (node && added.current === row.key) { added.current = null; node.focus(); } }}
            placeholder={takesHandle(row.network) ? t(row.network === "whatsapp" ? "numberPlaceholder" : "handlePlaceholder") : t("addressPlaceholder")} aria-invalid={wrong || undefined} aria-describedby={wrong ? `${id}-problem` : undefined}
            onChange={(event) => apply(rows.map((item) => item.key === row.key ? { ...item, typed: event.target.value } : item))} onBlur={onBlur} /></div>
          {wrong && <p id={`${id}-problem`} role="status" className="text-xs text-destructive">{t(row.network === "whatsapp" ? "wrongNumber" : takesHandle(row.network) ? "wrongHandle" : "wrongAddress")}</p>}</>;
      }}</CardField>)}
      {footer}
    </FieldCard>}
    <div className="st-stack"><Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" aria-expanded={choosing} disabled={rows.filter((row) => row.typed.trim()).length >= ministryPageLimits.socialLinks} onClick={() => setChoosing((value) => !value)}><Plus aria-hidden="true" />{t("add")}</Button></div>
    {choosing && <div className="st-card st-group" role="group" aria-label={t("choose")}>{socialChoices.map((network) => <button key={network} type="button" className="st-item" onClick={() => add(network)}>
      <span className="st-tile"><NetworkMark network={network} /></span><span className="st-grow"><span className="st-title">{nameOf(network)}</span></span></button>)}</div>}
  </div>;
}
