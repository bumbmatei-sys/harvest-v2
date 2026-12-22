"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, Clock, DollarSign, Mail, StickyNote } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { PersonActionRows, type PersonAction } from "@/components/crm/person-action-rows";
import { QuickGift } from "@/components/quick-create/quick-gift";
import { QuickNote } from "@/components/quick-create/quick-note";
import { QuickTask } from "@/components/quick-create/quick-task";
import { avatarTone } from "@/lib/avatar-tone";
import { mailtoHref } from "@/lib/copy-text";
import { initials } from "./format";

/** What this member may do from the sheet; each row is left out without its permission (the server checks every write again). */
export type PersonPeekRights = { note: boolean; followUp: boolean; gift: boolean };
export type PeekPerson = { id: string; name: string; caption: string; href: string; email: string };

/**
 * A person from the phone People list (navigation reference `person()`): the name card, which opens the full person page, then Send email (only with
 * an address), Add note, Schedule follow-up and Record gift. A form opens in place of the sheet with the person filled in; nothing is sent.
 */
export function PersonPeek({ tenantId, person, open, rights, onClose, onLeave }: {
  tenantId: string; person: PeekPerson | null; open: boolean; rights: PersonPeekRights; onClose: () => void; /** The card is taking the reader to the full page. */ onLeave: () => void;
}) {
  const t = useTranslations("QuickCreate"), shell = useTranslations("ComponentsAppShell");
  const [form, setForm] = useState<{ kind: "note" | "followUp" | "gift"; id: string; label: string } | null>(null);
  const start = (kind: "note" | "followUp" | "gift") => { if (!person) return; setForm({ kind, id: person.id, label: person.name }); onClose(); };
  const actions: PersonAction[] = !person ? [] : [
    ...(person.email ? [{ id: "email", icon: Mail, title: t("emailRow"), note: person.email, href: mailtoHref(person.email) }] : []),
    ...(rights.note ? [{ id: "note", icon: StickyNote, title: t("noteRow"), note: t("noteRowNote"), onSelect: () => start("note") }] : []),
    ...(rights.followUp ? [{ id: "followUp", icon: Clock, title: t("scheduleFollowUp"), note: t("followUpRowNote"), onSelect: () => start("followUp") }] : []),
    ...(rights.gift ? [{ id: "gift", icon: DollarSign, title: t("giftRow"), note: t("giftRowNote"), onSelect: () => start("gift") }] : []),
  ];
  const chosen = form && { id: form.id, label: form.label };
  return <>
    <PhoneSheet open={open && !!person} onOpenChange={(next) => { if (!next) onClose(); }}>
      {person && <PhoneSheetContent title={person.name} closeLabel={shell("phoneBack")} data-person-sheet="">
        <Link href={person.href} replace onClick={onLeave} data-person-card="" data-no-route-skeleton="" className="flex min-h-20 items-center gap-3 rounded-[15px] border bg-card p-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Avatar className="size-12" aria-hidden="true" data-avatar-tone={avatarTone(person.id)}><AvatarFallback className="bg-selected text-base font-semibold">{initials(person.name)}</AvatarFallback></Avatar>
          <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold">{person.name}</span><span className="block truncate text-[13px] text-muted-foreground">{person.caption}</span></span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
        <PersonActionRows className="mt-3" actions={actions} />
      </PhoneSheetContent>}
    </PhoneSheet>
    {form?.kind === "note" && <QuickNote tenantId={tenantId} canLinkPerson person={chosen!} onClose={() => setForm(null)} />}
    {form?.kind === "followUp" && <QuickTask kind="followUp" tenantId={tenantId} person={chosen!} onClose={() => setForm(null)} />}
    {form?.kind === "gift" && <QuickGift tenantId={tenantId} person={chosen!} onClose={() => setForm(null)} />}
  </>;
}
