/** Harvest-owned composition, no kit code of its own: the shared RecordPicker over the ministry's people, the gift form's field row, Button. */
"use client";
import { useId, useRef } from "react";
import { useTranslations } from "next-intl";
import { UserRound, X } from "lucide-react";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { useOnce } from "@/hooks/use-once";
import { useRequest } from "@/hooks/use-request";
import { contactInput } from "@/lib/contact-input";
import { cn } from "@/lib/utils";

/**
 * Choose a person for a gift, a pledge or a recurring gift. A name nobody has yet offers "Create person": the new person is chosen at once and what was
 * typed in the form stays. The people service makes one person per name and form (one key until it answers), and decides who may create.
 */
export function PersonPicker({ tenantId, value, onChange, trigger, align }: {
  tenantId: string; value: PickerItem | null; onChange: (person: PickerItem) => void; trigger: React.ReactNode; align?: "start" | "end";
}) {
  const t = useTranslations("ManualGiving"), errors = useTranslations("SaveAnswer"), request = useRequest(), once = useOnce();
  async function create(typed: string) {
    const parsed = contactInput.safeParse({ name: typed });
    if (!parsed.success) return t("personNameTooLong");
    const { name } = parsed.data;
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/contacts`, { method: "POST", headers: { "Idempotency-Key": once.key(name) }, body: { name } });
    const lost = once.answered(result);
    if (!result.ok) return lost ? errors("maybeSavedSafe") : result.error;
    onChange({ id: result.data.id, label: name });
    return null;
  }
  return <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={value ? [value.id] : []}
    title={t("choosePerson")} placeholder={t("searchPeople")} emptyLabel={t("noPeople")} align={align} trigger={trigger}
    onSelect={(item) => onChange({ id: item.id, label: item.label })} createLabel={(name) => t("createPersonNamed", { name })} onCreate={create} />;
}

/** The chosen person as a form row: the name, Choose or Change, and Clear. */
export function PersonRow({ tenantId, value, onChange, emptyLabel, className, labelId }: {
  tenantId: string; value: PickerItem | null; onChange: (person: PickerItem | null) => void; /** Shown while nobody is chosen. */ emptyLabel: string; className?: string;
  /** For a label that names the row's value. */ labelId?: string;
}) {
  const t = useTranslations("ManualGiving"), choose = useRef<HTMLButtonElement>(null);
  return <div data-form-row="" className={cn("flex items-center gap-2 border px-3", className)}>
    <UserRound className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
    <span id={labelId} data-gift-person="" className={cn("min-w-0 flex-1 truncate text-sm", !value && "text-muted-foreground")}>{value?.label ?? emptyLabel}</span>
    <PersonPicker tenantId={tenantId} value={value} onChange={onChange} align="end"
      trigger={<Button ref={choose} type="button" size="sm" variant="ghost" className="h-7 text-xs max-lg:h-11" aria-label={value ? t("changePerson") : t("choosePerson")}>{value ? t("change") : t("choose")}</Button>} />
    {value && <Button type="button" size="icon-sm" variant="ghost" className="max-lg:size-11" aria-label={t("clearPerson")} onClick={() => { onChange(null); choose.current?.focus(); }}><X aria-hidden="true" /></Button>}
  </div>;
}

/** The labelled field of the giving forms. */
export function PersonField({ tenantId, value, onChange, optional = true }: { tenantId: string; value: PickerItem | null; onChange: (person: PickerItem | null) => void; optional?: boolean }) {
  const t = useTranslations("ManualGiving"), f = useTranslations("Fundraising"), id = useId();
  return <Field>
    <FieldLabel id={id}>{t("fields.person")}{optional && <>{" "}<span className="text-muted-foreground font-normal">{f("optional")}</span></>}</FieldLabel>
    <div role="group" aria-labelledby={id}><PersonRow tenantId={tenantId} value={value} onChange={onChange} emptyLabel={t("noPerson")} className="min-h-11 rounded-md lg:min-h-9" /></div>
  </Field>;
}
