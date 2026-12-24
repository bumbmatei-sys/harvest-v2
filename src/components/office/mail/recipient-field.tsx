"use client";
import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { MailAvatar } from "@/components/office/mail/mail-avatar";
import { validEmail } from "@/lib/office/mail";
import { cn } from "@/lib/utils";

export type Person = { address: string; name?: string };
type ContactRow = { name?: string; identifiers?: { kind: string; value: string }[] };

/**
 * One address line (To, Cc or Bcc): chosen addresses as chips, and suggestions from the addresses already in this conversation and from People. People are
 * searched with the CRM's own list endpoint, so only someone who may read People is offered anyone from it.
 */
export function RecipientField({ tenantId, field, label, values, onChange, text, onText, known, inputRef, trailing, phone = false }: {
  tenantId: string; field: "to" | "cc" | "bcc"; label: string; values: string[]; onChange: (values: string[]) => void; known: Person[];
  /** The half-typed address, held by the composer so it counts as unsaved text. */
  text: string; onText: (text: string) => void;
  inputRef?: React.Ref<HTMLInputElement>; trailing?: React.ReactNode;
  /** Phones: a taller row whose value follows its label directly. */
  phone?: boolean;
}) {
  const t = useTranslations("OfficeMail.compose");
  const id = useId();
  const [names, setNames] = useState<Record<string, string>>({});
  const [focused, setFocused] = useState(false), [found, setFound] = useState<{ query: string; people: Person[] }>({ query: "", people: [] });
  const query = useDebouncedValue(text.trim(), 200);

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    fetch(`/api/workspaces/${tenantId}/contacts?${new URLSearchParams({ q: query })}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => response.ok ? (await response.json() as { rows?: ContactRow[] }).rows ?? [] : [])
      .then((rows) => setFound({ query, people: rows.flatMap((row) => (row.identifiers ?? []).filter((item) => item.kind === "email").map((item) => ({ address: item.value, name: row.name }))) }), () => undefined);
    return () => controller.abort();
  }, [tenantId, query]);

  const split = (value: string) => value.split(/[,;\s]+/).map((item) => item.trim()).filter(Boolean);
  const commit = (added: string[]) => {
    for (const person of found.people) if (person.name && added.includes(person.address)) setNames((current) => ({ ...current, [person.address]: person.name! }));
    const next = [...values];
    for (const value of added) if (!next.some((item) => item.toLowerCase() === value.toLowerCase())) next.push(value);
    onChange(next); onText("");
  };
  const lower = text.trim().toLowerCase();
  const suggestions = !lower ? [] : [...[...known].sort((a, b) => Number(!!b.name) - Number(!!a.name)).filter((person) => `${person.name ?? ""} ${person.address}`.toLowerCase().includes(lower)), ...(found.query === query ? found.people : [])]
    .filter((person, index, all) => all.findIndex((other) => other.address.toLowerCase() === person.address.toLowerCase()) === index && !values.some((value) => value.toLowerCase() === person.address.toLowerCase()))
    .slice(0, 6);

  return <div className="border-b focus-within:border-ring">
    <div className={cn("flex items-center gap-2", phone ? "min-h-[55px]" : "min-h-12")}>
      <label htmlFor={id} className={cn("shrink-0 self-start text-muted-foreground", phone ? "pt-[17px] text-[15px] after:content-[':']" : "w-9 pt-3.5 text-sm")}>{label}</label>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 py-1" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.querySelector("input")?.focus(); }}>
        {values.map((value) => { const name = known.find((person) => person.name && person.address.toLowerCase() === value.toLowerCase())?.name ?? names[value]; return <span key={value} title={value}
          className={cn("inline-flex max-w-full items-center gap-1 rounded-full bg-muted ps-1 text-sm font-medium", !validEmail(value) && "border border-destructive text-destructive")} data-testid="recipient" data-address={value}>
          <MailAvatar label={name || value} className="size-[26px] text-xs" /><span className="truncate">{name || value}</span>
          <Button type="button" variant="ghost" size="icon-responsive" className="-ms-2 shrink-0 rounded-full" aria-label={t("removeRecipient", { person: value })} onClick={() => onChange(values.filter((item) => item !== value))}><X aria-hidden="true" /></Button>
        </span>; })}
        <Input ref={inputRef} id={id} data-recipient-input={field} type="text" inputMode="email" autoComplete="off" value={text}
          className={cn(!values.length || text ? "h-11 min-w-32 flex-1" : focused ? "h-11 w-0 min-w-px flex-1" : "sr-only", "rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 dark:bg-transparent")}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); if (text.trim()) commit(split(text)); }}
          onChange={(event) => { const value = event.target.value; if (/[,;]/.test(value)) commit(split(value)); else onText(value); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && text.trim()) { event.preventDefault(); commit(split(text)); }
            if (event.key === "Backspace" && !text && values.length) onChange(values.slice(0, -1));
          }} />
      </div>
      {trailing}
    </div>
    {focused && suggestions.length > 0 && <ul className="pb-2 ps-19" aria-label={t("suggestions")} data-testid="suggestions">
      {suggestions.map((person) => <li key={person.address}>
        {/* Pointer down keeps the focus in the field, so choosing does not first commit the half-typed text. */}
        <Button type="button" variant="ghost" size="responsive" className="w-full justify-start gap-2 font-normal" onPointerDown={(event) => event.preventDefault()} onClick={() => commit([person.address])}>
          {person.name && <span className="truncate font-medium">{person.name}</span>}<span className="truncate text-muted-foreground">{person.address}</span>
        </Button></li>)}
    </ul>}
  </div>;
}
