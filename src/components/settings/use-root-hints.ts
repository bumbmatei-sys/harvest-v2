"use client";
import { useEffect, useState } from "react";
import { useRequest } from "@/hooks/use-request";
import { openInvitations, type Invitation, type MemberAccess } from "@/lib/member-access-ui";
import type { MinistryPageRead } from "@/lib/ministry-page";
import type { PlanUsageView } from "@/lib/plan-usage";

export type RootHints = {
  members?: number; invitations?: number; owner?: string; handle?: string; locations?: number; logo?: string | null; plan?: PlanUsageView["plan"];
  linked?: number; language?: string | null; calendar?: boolean; ministries?: number;
};
/** What each Settings row needs: only the rows on screen are asked about, and a refused or failed read just leaves that row without a value. */
export type RootHintNeeds = { tenantId?: string; members?: boolean; handle?: boolean; page?: boolean; plan?: boolean; connections?: boolean; language?: boolean; calendar?: boolean; ministries?: boolean };

// What was last read, per person and ministry: a list or card drawn again shows it at once while the reads run behind it.
const seen = new Map<string, RootHints>();

/** The muted values at the end of the phone Settings rows (the reference's counts and names), read from the same routes their screens use. */
export function useRootHints(owner: string, { tenantId, members, handle, page, plan, connections, language, calendar, ministries }: RootHintNeeds): RootHints {
  const request = useRequest(), key = `${owner}:${tenantId ?? "personal"}`, [read, setRead] = useState<{ key: string; hints: RootHints }>({ key, hints: seen.get(key) ?? {} });
  useEffect(() => {
    let live = true;
    const put = (next: RootHints) => { seen.set(key, { ...seen.get(key), ...next }); if (live) setRead({ key, hints: seen.get(key)! }); };
    const get = async <T,>(path: string, pick: (data: T) => RootHints) => { const result = await request<T>(path, { method: "GET" }); if (result.ok) put(pick(result.data)); };
    const base = `/api/workspaces/${tenantId}`;
    if (tenantId && members) {
      void get<MemberAccess[]>(`${base}/access`, (list) => { const owner = list.find((entry) => entry.role === "owner"); return { members: list.length, owner: owner ? owner.name || owner.email : undefined }; });
      void get<Invitation[]>(`${base}/invitations`, (list) => ({ invitations: openInvitations(list, new Date()).length }));
    }
    if (tenantId && handle) void get<{ handle: string | null }>(`${base}/link-in-bio?peek=1`, (data) => ({ handle: data.handle ?? undefined }));
    if (tenantId && page) void get<MinistryPageRead>(`${base}/profile`, (read) => ({ locations: read.locations.length, logo: typeof read.fields.logo === "string" ? `${read.fields.logo}?v=${read.version}` : null }));
    if (tenantId && plan) void get<PlanUsageView>(`${base}/plan`, (usage) => ({ plan: usage.plan }));
    if (tenantId && connections) void get<{ connections: unknown[] }>(`${base}/social/connections`, (data) => ({ linked: data.connections.length }));
    if (language) void get<{ locale: string | null }>("/api/account/profile", (profile) => ({ language: profile.locale }));
    if (calendar) void get<{ active: boolean }>("/api/account/community-calendar", (state) => ({ calendar: state.active }));
    if (ministries) void get<unknown[]>("/api/workspaces", (list) => ({ ministries: list.length }));
    return () => { live = false; };
  }, [key, tenantId, members, handle, page, plan, connections, language, calendar, ministries, request]);
  return read.key === key ? read.hints : seen.get(key) ?? {};
}
