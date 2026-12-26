/** Derived from Shadcn UI Kit item dashboard-modal4 (premium), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Lock, Search, Users, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import UserAvatar from "@/components/user-avatar";
import { useDocsCall } from "@/components/docs/docs-api";
import { shareRoles, type ShareRole } from "@/lib/docs";
import type { Sharing } from "@/server/docs-sharing";
import type { PageShareView } from "@/server/docs-page-shares";
import { searchIncludes } from "@/lib/search-fold";

type Access = "private" | ShareRole;
type View = { shares: { userId: string; name: string; role: ShareRole }[]; people: { userId: string; name: string }[]; canManage: boolean; ownerId?: string; access?: Access };

/**
 * Permissions tab of the share sheet: the kit's invite row (search a member, role select, Invite), its divided member list (avatar, name, a small role
 * select, the owner marked) and, for the whole doc, its footer access select (Private or every ministry member at a role). Uses the existing
 * sharing routes: doc shares and visibility (`/sharing`, `/shares`) or this page's shares (`/pages/:id/shares`). Members only; nobody outside the ministry.
 */
export function SharePermissions({ tenantId, docId, pageId, scope, ownerName, onChanged }: { tenantId: string; docId: string; pageId: string; scope: "page" | "doc"; ownerName: string; onChanged: () => void }) {
  const t = useTranslations("Docs"), call = useDocsCall(tenantId, docId);
  const base = scope === "doc" ? "" : `/pages/${pageId}/shares`;
  const [data, setData] = useState<View | null>(null), [error, setError] = useState(""), [query, setQuery] = useState(""), [chosen, setChosen] = useState<{ userId: string; name: string } | null>(null), [role, setRole] = useState<ShareRole>("view");
  const read = useCallback(async (): Promise<{ view: View } | { error: string }> => {
    if (scope === "doc") { const r = await call<Sharing>("GET", "/sharing"); return r.ok ? { view: { shares: r.data.shares, people: r.data.people, canManage: r.data.canManage, ownerId: r.data.ownerId, access: r.data.visibility === "private" ? "private" : r.data.ministryAccess } } : { error: r.error }; }
    const r = await call<PageShareView>("GET", base); return r.ok ? { view: r.data } : { error: r.error };
  }, [call, scope, base]);
  const show = useCallback((r: { view: View } | { error: string }) => { if ("view" in r) setData(r.view); else setError(r.error); }, []);
  useEffect(() => { let live = true; void read().then((r) => { if (live) show(r); }); return () => { live = false; }; }, [read, show]);
  async function act(method: string, path: string, body?: unknown) {
    setError(""); const r = await call(method, `${base || ""}${path}`, body);
    if (!r.ok) { setError(r.error); return false; }
    show(await read()); onChanged(); return true;
  }
  const sharePath = scope === "doc" ? "/shares" : "";
  const manage = data?.canManage ?? false, needle = query.trim().toLowerCase();
  const matches = data && needle && !chosen ? data.people.filter((p) => searchIncludes(p.name, needle) && p.userId !== data.ownerId).slice(0, 6) : [];
  const owner = data?.ownerId ? { name: ownerName } : undefined;
  const roleSelect = (value: ShareRole, change: (r: ShareRole) => void, label: string, small = false) => <Select value={value} onValueChange={(v) => change(v as ShareRole)}>
    <SelectTrigger size={small ? "sm" : "default"} aria-label={label} className="min-h-11 lg:min-h-9"><SelectValue /></SelectTrigger>
    <SelectContent align="end">{shareRoles.map((r) => <SelectItem key={r} value={r} className="min-h-11">{t(`role.${r}`)}</SelectItem>)}</SelectContent></Select>;
  return <div className="flex flex-col gap-4 p-4" data-share-permissions>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {manage && <form className="flex items-start gap-2" onSubmit={async (e) => { e.preventDefault(); if (chosen && await act("POST", sharePath, { userId: chosen.userId, role })) { setChosen(null); setQuery(""); } }}>
      <Field className="relative flex-1"><FieldLabel htmlFor="share-person" className="sr-only">{t("inviteByName")}</FieldLabel>
        <InputGroup className="min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput id="share-person" autoComplete="off" placeholder={t("searchPeople")} value={chosen ? chosen.name : query} onChange={(e) => { setChosen(null); setQuery(e.target.value); }} /></InputGroup>
        {matches.length > 0 && <ul className="absolute inset-x-0 top-full z-10 mt-1 rounded-md border bg-popover p-1 shadow-md" aria-label={t("people")}>{matches.map((p) => <li key={p.userId}>
          <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-accent" onClick={() => setChosen(p)}><UserAvatar name={p.name} className="size-6 text-xs" />{p.name}</button></li>)}</ul>}
        {needle && !chosen && matches.length === 0 && <p className="text-xs text-muted-foreground">{t("noPeopleMatch")}</p>}
      </Field>
      {roleSelect(role, setRole, t("inviteRole"))}
      <Button type="submit" className="min-h-11 lg:min-h-9" disabled={!chosen}>{t("invite")}</Button>
    </form>}
    {data && <section aria-label={t("peopleWithAccess")} className="flex flex-col divide-y">
      {scope === "doc" && owner && <div className="flex min-h-14 items-center justify-between gap-3 py-2"><div className="flex min-w-0 items-center gap-3"><UserAvatar name={owner.name} className="size-8 text-xs" /><span className="truncate font-medium">{owner.name}</span></div><span className="px-2 text-xs text-muted-foreground">{t("owner")}</span></div>}
      {data.shares.map((s) => <div key={s.userId} className="flex min-h-14 items-center justify-between gap-3 py-2">
        <div className="flex min-w-0 items-center gap-3"><UserAvatar name={s.name} className="size-8 text-xs" /><span className="truncate font-medium">{s.name}</span></div>
        <div className="flex items-center gap-1">{manage ? <>{roleSelect(s.role, (r) => void act("POST", sharePath, { userId: s.userId, role: r }), t("roleOf", { name: s.name }), true)}
          <Button type="button" variant="ghost" size="icon" className="size-11 lg:size-9" aria-label={t("removeAccess", { name: s.name })} onClick={() => void act("DELETE", `${sharePath}/${s.userId}`)}><X aria-hidden="true" /></Button></>
          : <span className="px-2 text-xs text-muted-foreground">{t(`role.${s.role}`)}</span>}</div>
      </div>)}
      {scope === "page" && data.shares.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("pageShareNone")}</p>}
    </section>}
    {data && scope === "doc" && data.access && <div className="flex items-center gap-3 border-t pt-4" data-share-access>
      {data.access === "private" ? <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      <Select value={data.access} disabled={!manage} onValueChange={(v) => void act("PUT", "/sharing", v === "private" ? { visibility: "private" } : { visibility: "ministry", ministryAccess: v })}>
        <SelectTrigger aria-label={t("accessLevel")} className="min-h-11 w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="private" className="min-h-11">{t("accessPrivate")}</SelectItem>
          {shareRoles.map((r) => <SelectItem key={r} value={r} className="min-h-11">{t(`accessMinistry.${r}`)}</SelectItem>)}
        </SelectContent></Select>
    </div>}
  </div>;
}
