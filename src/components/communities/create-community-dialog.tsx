/** Derived from Shadcn UI Kit item form-layout11 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 7). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PhoneSheet, PhoneSheetContent, PhoneSheetTrigger } from "@/components/phone-nav/phone-sheet";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { suggestSlug } from "@/lib/community-editor";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { useCrmRequest } from "@/components/crm/request";
import { useCreateIntent } from "@/hooks/use-create-intent";

export function CreateCommunityDialog({ tenantId, buttonClassName = "min-h-11" }: { tenantId: string; buttonClassName?: string }) {
  const drawer = useTranslations("ComponentsPhoneDrawer");
  const t = useTranslations("CreateCommunityDialog"), screens = useTranslations("CommunityScreens"), router = useRouter(), request = useCrmRequest();
  const [open, setOpen] = useState(false), [name, setName] = useState(""), [slug, setSlug] = useState(""), [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useCreateIntent("community", () => setOpen(true));
  async function submit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/communities`, { method: "POST", body: { name: name.trim(), slug } });
    if (!result.ok) { setError(result.error); setBusy(false); return; }
    router.push(`/workspaces/${tenantId}/communities/${result.data.id}/edit`);
  }
  return <PhoneSheet open={open} onOpenChange={setOpen}>
    <PhoneSheetTrigger asChild><Button className={buttonClassName}><Plus aria-hidden="true" />{t("open")}</Button></PhoneSheetTrigger>
    {/* The shared drawer: at the bottom on a phone, a centred window on a computer. */}
    <PhoneSheetContent fit busy={busy} title={t("title")} closeLabel={drawer("close")} className="overflow-y-auto" data-phone-form="" onOpenAutoFocus={(event) => {
      // The computer starts in the name; a phone starts nowhere, so no keyboard and no ring on the X.
      event.preventDefault();
      const sheet = event.currentTarget as HTMLElement;
      (window.matchMedia("(min-width: 1024px)").matches ? sheet.querySelector<HTMLElement>("#new-community-name") : sheet)?.focus();
    }}><form onSubmit={submit} className="space-y-5">
      <Field><FieldLabel htmlFor="new-community-name">{t("name")}</FieldLabel>
        <Input id="new-community-name" className="min-h-11" value={name} maxLength={80} required onChange={(e) => { setName(e.target.value); if (!edited) setSlug(suggestSlug(e.target.value)); }} /></Field>
      <Field><FieldLabel htmlFor="new-community-slug">{t("address")}</FieldLabel>
        <InputGroup className="min-h-11"><InputGroupAddon><InputGroupText>{screens("addressPrefix")}</InputGroupText></InputGroupAddon>
          <InputGroupInput id="new-community-slug" className="min-h-11" value={slug} maxLength={48} required pattern="[a-z0-9](?:[a-z0-9\-]{1,46}[a-z0-9])" onChange={(e) => { setEdited(true); setSlug(e.target.value.toLowerCase()); }} /></InputGroup></Field>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <div><Button type="submit" className="min-h-11 w-full" disabled={busy || !name.trim() || !slug}>{t(busy ? "creating" : "create")}</Button></div>
    </form></PhoneSheetContent>
  </PhoneSheet>;
}
