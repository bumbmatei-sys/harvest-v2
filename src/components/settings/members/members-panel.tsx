/** Derived from Shadcn UI Kit item tables5 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the members table layout (avatar, name and email, a role, a muted count column, search by name or email and a role filter, "No members match" with Reset filters) drawn on Harvest's shared DataTable (no TanStack Table). Kit layout, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Ellipsis, Plus, Search, UsersRound } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { featureCount, filterMembers, openInvitations, roleFilters, sortMembers, type Invitation, type MemberAccess, type RoleFilter } from "@/lib/member-access-ui";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import UserAvatar from "@/components/user-avatar";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { InvitationList } from "./invitation-list";
import { InviteDialog } from "./invite-dialog";
import { MemberSheet } from "./member-sheet";

type Loaded = { members: MemberAccess[]; invitations: Invitation[] };

/**
 * Settings > Members (owners and admins): who is in the ministry and what each person can open, open invitations, and Invite. Reads the access and
 * invitation routes; every change goes through them and the database decides (only an owner changes an admin; a ministry keeps an owner).
 */
export function MembersPanel({ tenantId, role }: { tenantId: string; role: string }) {
  const t = useTranslations("MembersSettings"), phone = useMediaQuery("(max-width: 1023.98px)");
  const [data, setData] = useState<Loaded | "error" | null>(null), [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState(""), [filter, setFilter] = useState<RoleFilter>("all");
  const [editing, setEditing] = useState<MemberAccess | null>(null), [inviting, setInviting] = useState(false);
  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const [members, invitations] = await Promise.all([`/api/workspaces/${tenantId}/access`, `/api/workspaces/${tenantId}/invitations`]
          .map((path) => fetch(path, { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : Promise.reject(new Error(String(response.status))))));
        if (!controller.signal.aborted) setData({ members: members as MemberAccess[], invitations: invitations as Invitation[] });
      } catch { if (!controller.signal.aborted) setData((current) => current ?? "error"); }
    })();
    return () => controller.abort();
  }, [tenantId, attempt]);
  const owner = role === "owner";
  const members = useMemo(() => data && data !== "error" ? sortMembers(data.members) : [], [data]);
  const shown = filterMembers(members, query, filter);
  const invitations = useMemo(() => data && data !== "error" ? openInvitations(data.invitations, new Date()) : [], [data]);

  if (data === null) return <div className="space-y-3" aria-busy="true" data-testid="members-loading"><Skeleton className="h-11 w-full max-w-sm" /><Skeleton className="h-40 w-full" /></div>;
  if (data === "error") return <Alert variant="destructive" role="alert" className="max-w-xl"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={() => { setData(null); reload(); }}>{t("retry")}</Button></AlertDescription></Alert>;

  const columns: DataTableColumn[] = [
    { id: "person", header: t("columns.person"), card: "title", className: "w-full max-w-0" },
    { id: "role", header: t("columns.role") },
    { id: "features", header: t("columns.features"), showFrom: "@md" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const rows: DataTableRow[] = shown.map((member) => {
    const name = member.name ?? member.email, count = featureCount(member);
    return {
      id: member.userId, label: name,
      cells: {
        person: <div className="flex min-w-0 items-center gap-3" data-member-row={member.email}>
          <UserAvatar name={name} className="size-8 border" />
          <div className="flex min-w-0 flex-col"><span className="truncate font-medium">{name}</span><span className="truncate text-xs text-muted-foreground">{member.email}</span></div>
        </div>,
        role: <Badge variant="outline">{t(`roles.${member.role as "member"}`)}</Badge>,
        features: <span className="whitespace-nowrap text-muted-foreground tabular-nums">{count === null ? t("features.all") : t("features.count", { count })}</span>,
        actions: <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label={t("rowActions", { name })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48"><DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setEditing(member)}>{member.role === "owner" ? t("viewAccess") : t("editAccess")}</DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>,
      },
    };
  });
  const count = t("count", { count: shown.length });

  return <div className="space-y-4" data-members-panel="">
    <div className="flex items-center gap-2">
      <div data-phone-pill-search="" className="min-w-0 flex-1 lg:max-w-72"><InputGroup className="max-lg:h-auto">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("search")} aria-label={t("search")} className="max-lg:min-h-11" />
      </InputGroup></div>
      {phone ? <PhoneRoundButton label={t("invite.open")} onClick={() => setInviting(true)} data-invite-open=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
        : <Button type="button" className="ms-auto" onClick={() => setInviting(true)} data-invite-open=""><Plus aria-hidden="true" />{t("invite.open")}</Button>}
    </div>
    <div data-density="compact"><ChipRow label={t("roleFilter")} labelHidden className="mx-0 px-0" chips={roleFilters.map((value) => ({ id: value, label: value === "all" ? t("allRoles") : t(`roles.${value}`), active: filter === value, onSelect: () => setFilter(value) }))} /></div>
    <p className="text-sm text-muted-foreground" data-members-count="">{count}</p>
    {phone ? (shown.length ? <ItemGroup aria-label={t("listLabel")} className="gap-0 rounded-xl border px-4 has-data-[size=sm]:gap-0" data-member-list="">
      {shown.map((member) => { const name = member.name ?? member.email, count = featureCount(member);
        return <div key={member.userId} role="listitem" className="border-b last:border-b-0"><Item size="sm" asChild className="min-h-14 w-full rounded-none border-0 px-0 text-start">
          <button type="button" onClick={() => setEditing(member)} aria-label={t("rowActions", { name })} data-member-row={member.email}>
            <ItemMedia><UserAvatar name={name} className="size-9 border" /></ItemMedia>
            <ItemContent className="min-w-0 gap-0.5"><ItemTitle className="max-w-full truncate">{name}</ItemTitle>
              <ItemDescription className="truncate text-xs">{count === null ? t(`roles.${member.role as "member"}`) : t("roleWithAreas", { role: t(`roles.${member.role as "member"}`), areas: t("features.count", { count }) })}</ItemDescription></ItemContent>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </button></Item></div>; })}
    </ItemGroup> : <EmptyState icon={UsersRound} size="compact" title={t("noMatch")} action={<Button type="button" variant="outline" onClick={() => { setQuery(""); setFilter("all"); }}>{t("resetFilters")}</Button>} />)
      : <DataTable label={t("listLabel")} columns={columns} rows={rows}
      empty={<EmptyState icon={UsersRound} size="compact" title={t("noMatch")} action={<Button type="button" variant="outline" onClick={() => { setQuery(""); setFilter("all"); }}>{t("resetFilters")}</Button>} />} />}
    <InvitationList tenantId={tenantId} invitations={invitations} onChanged={reload} />
    <InviteDialog tenantId={tenantId} open={inviting} owner={owner} onOpenChange={setInviting} onInvited={reload} />
    <MemberSheet tenantId={tenantId} member={editing} owner={owner} onClose={() => setEditing(null)} onSaved={reload} />
  </div>;
}
