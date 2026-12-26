"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Plus, UserPlus } from "lucide-react";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { QuickPerson } from "@/components/quick-create/quick-person";
import { Button } from "@/components/ui/button";
import { useCreateIntent } from "@/hooks/use-create-intent";

/** The Add person buttons of the People list and an organization's page. They open the same window as Create > Person. Editing happens inline on the record page. */
export function ContactForm({ tenantId, company, variant = "default", phoneTrigger = false }: { tenantId: string; company?: { id: string; name: string }; variant?: "default" | "outline"; /** On the phone list, a round add button (prototype) replaces the text button. */ phoneTrigger?: boolean }) {
  const t = useTranslations("ComponentsContactForm");
  const [open, setOpen] = useState(false);
  // The People list answers the phone create menu (`?create=person`); the company page's "New person" does not.
  useCreateIntent("person", () => setOpen(true), !company);
  return <>
    <Button type="button" size="responsive" variant={variant} className={phoneTrigger ? "phone-list:hidden" : undefined} onClick={() => setOpen(true)}><Plus aria-hidden="true" />{company ? t("newPerson") : t("addContact")}</Button>
    {phoneTrigger && <PhoneRoundButton label={t("addContact")} data-list-add className="hidden phone-list:inline-flex" onClick={() => setOpen(true)}><UserPlus aria-hidden="true" className="size-5" /></PhoneRoundButton>}
    {open && <QuickPerson tenantId={tenantId} company={company} onClose={() => setOpen(false)} />}
  </>;
}
