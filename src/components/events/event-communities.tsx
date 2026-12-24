"use client";
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCrmRequest } from "@/components/crm/request";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { memberInitials } from "@/lib/community-members";
import { newCommunity } from "@/lib/new-community";
import { cn } from "@/lib/utils";

export type EventCommunity = { id: string; name: string; members: number | null; shown: boolean };

/** Which communities show the event. Each tap is saved at once, for a series on every date. */
export function EventCommunities({ tenantId, endpoint, value, onChange, disabled }: { tenantId: string; endpoint: string; value: EventCommunity[]; onChange: (next: (current: EventCommunity[]) => EventCommunity[]) => void; disabled: boolean }) {
  const t = useTranslations("EventBuilder"), request = useCrmRequest();
  const [busy, setBusy] = useState(""), [error, setError] = useState(""), [naming, setNaming] = useState(false);
  async function place(id: string, shown: boolean) {
    setBusy(id); setError("");
    const result = await request(`${endpoint}/communities/${id}`, { method: shown ? "PUT" : "DELETE" });
    setBusy("");
    if (!result.ok) { setError(result.error); return false; }
    onChange((current) => current.map((item) => item.id === id ? { ...item, shown } : item));
    return true;
  }
  async function create(name: string) {
    const made = await newCommunity(request, `/api/workspaces/${tenantId}/communities`, name);
    if (!made.ok) return made.error;
    onChange((current) => [...current, { id: made.data.id, name, members: null, shown: false }]);
    await place(made.data.id, true);
  }
  const row = "flex min-h-14 w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-60";
  return <div className="grid gap-3">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <ul className="rounded-[18px] bg-[var(--hv-field)] px-3">
      {value.map((item) => <li key={item.id} className="border-b border-[var(--hv-row-line)]"><button type="button" role="checkbox" aria-checked={item.shown} aria-label={item.name} disabled={disabled || !!busy} onClick={() => void place(item.id, !item.shown)} className={row}>
        <Avatar><AvatarFallback aria-hidden="true">{memberInitials(item.name)}</AvatarFallback></Avatar>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.name}</span>{item.members !== null && <span className="block text-xs text-muted-foreground">{t("members_count", { count: item.members })}</span>}</span>
        <Check aria-hidden="true" className={cn("size-5 shrink-0 text-[var(--hv-blue)]", !item.shown && "invisible")} />
      </button></li>)}
      {/* The plus is blue; the words keep the text colour, which is readable on the grey box in light. */}
      <li><button type="button" disabled={disabled || !!busy} onClick={() => setNaming(true)} className={cn(row, "text-sm font-medium")}><span className="grid size-8 shrink-0 place-items-center"><Plus aria-hidden="true" className="size-5 text-[var(--hv-blue)]" /></span>{t("newCommunity")}</button></li>
    </ul>
    <NameSheet open={naming} onOpenChange={setNaming} title={t("newCommunity")} label={t("communityName")} submitLabel={t("createCommunity")} onSubmit={create} />
  </div>;
}
