/** Harvest-owned: putting a form on the page without leaving the builder. Existing forms (drafts marked), or a new one made by the forms engine from a starter. No kit code. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Plus } from "lucide-react";
import { useCrmRequest } from "@/components/crm/request";
import { phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { templates } from "@/lib/crm-forms";
import { tapArea } from "@/lib/tap-area";

const starters = ["contact", "prayer", "volunteer", "visitor"] as const;
export type PickedForm = { title: string; slug: string; formId?: string };

/** The public address the form gets when the page is published: its name and a few random characters, so it is free. */
export const newFormSlug = (title: string) => `${title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "form"}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;

export function FormChooser({ tenantId, published, drafts, canCreate, onPick, signup }: {
  tenantId: string; published: { slug: string; title: string }[]; drafts: { formId: string; title: string }[]; canCreate: boolean; onPick: (form: PickedForm, created: boolean) => void;
  /** Set for a newsletter sign-up form: the lists it can fill. The wording and the confirmation by mail come from the forms engine. */ signup?: { lists: { id: string; name: string }[]; title: string };
}) {
  const t = useTranslations("LinkInBio.formChooser"), forms = useTranslations("CrmForms.templates"), request = useCrmRequest();
  const none = published.length + drafts.length === 0;
  const [listId, setListId] = useState(signup?.lists[0]?.id ?? "");
  const [creating, setCreating] = useState(none), [starter, setStarter] = useState<typeof starters[number]>("contact"), [busy, setBusy] = useState(false), [error, setError] = useState("");

  async function create() {
    setBusy(true); setError("");
    const api = `/api/workspaces/${tenantId}`;
    let made: Awaited<ReturnType<typeof request<{ id: string }>>>;
    if (signup) {
      let list = listId;
      if (!list) {
        // No list yet: one is made, so the form has somewhere to put people.
        const audience = await request<{ id: string }>(`${api}/newsletter/audiences`, { method: "POST", body: { name: t("listName") } });
        const added = audience.ok ? await request<{ id: string }>(`${api}/newsletter/lists`, { method: "POST", body: { audienceId: audience.data.id, name: t("listName") } }) : audience;
        if (!added.ok) { setBusy(false); setError(added.error); return; }
        list = added.data.id; setListId(list);
      }
      made = await request<{ id: string }>(`${api}/newsletter/forms`, { method: "POST", body: { listIds: [list] } });
    } else made = await request<{ id: string }>(`${api}/crm/forms`, { method: "POST", body: { template: starter, destination: { type: "people" } } });
    setBusy(false);
    if (!made.ok) { setError(made.error); return; }
    const title = signup ? signup.title : forms(`${starter}.name`);
    onPick({ formId: made.data.id, title, slug: newFormSlug(title) }, true);
  }

  if (creating && canCreate) return <div className="flex flex-col gap-3" data-form-chooser="new">
    {signup ? (signup.lists.length > 1 && <Label htmlFor="signup-list" className="flex flex-col items-stretch gap-2">{t("list")}
      <NativeSelect id="signup-list" className="min-h-11 w-full" value={listId} onChange={(event) => setListId(event.target.value)}>{signup.lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}</NativeSelect></Label>)
    : <RadioGroup value={starter} onValueChange={(value) => setStarter(value as typeof starter)} aria-label={t("starter")} className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {starters.map((id) => <Label key={id} htmlFor={`starter-${id}`} className="flex min-h-14 min-w-0 items-center gap-3 rounded-xl border px-3 py-2 font-normal">
          <RadioGroupItem id={`starter-${id}`} value={id} className={tapArea.box} />
          <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{forms(`${id}.name`)}</span>
            <span className="block truncate text-xs text-muted-foreground">{templates[id].map((question) => forms(`${id}.q.${question.key}` as never)).join(", ")}</span></span>
        </Label>)}
      </RadioGroup>}
    {signup && signup.lists.length <= 1 && <p className="text-sm">{t("goesTo", { list: signup.lists[0]?.name ?? t("listName") })}</p>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <Button type="button" className="min-h-11" disabled={busy} onClick={() => void create()}>{t("addToPage")}</Button>
  </div>;

  return <div className="flex flex-col" data-form-chooser="list">
    {canCreate ? <button type="button" className={phoneSheetOption} onClick={() => setCreating(true)}><Plus aria-hidden="true" />{t("new")}</button>
      : <p className="px-1 py-2 text-sm text-muted-foreground">{t(signup ? "cannotCreateSignup" : "cannotCreate")}</p>}
    {[...drafts.map((form) => ({ key: form.formId, title: form.title, draft: true, pick: (): PickedForm => ({ formId: form.formId, title: form.title, slug: newFormSlug(form.title) }) })),
      ...published.map((form) => ({ key: form.slug, title: form.title, draft: false, pick: (): PickedForm => ({ title: form.title, slug: form.slug }) }))].map((form) => <button key={form.key} type="button" className={phoneSheetOption} onClick={() => onPick(form.pick(), false)}>
      <span className="min-w-0 flex-1 truncate text-start">{form.title}</span>{form.draft && <StatusBadge tone="pending" label={t("draft")} />}<ChevronRight aria-hidden="true" className="rtl:rotate-180" />
    </button>)}
  </div>;
}
