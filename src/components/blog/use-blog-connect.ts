"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRequest } from "@/hooks/use-request";
import { platformLabels } from "@/lib/social/labels";
import { notify } from "@/lib/toast";
import type { ExternalBlogPlatform } from "@/lib/external-blog";

/** A sign-in that left for the blog and has not been confirmed yet. `attempt` is sealed by the server and useless to anyone else. */
type Pending = { platform: ExternalBlogPlatform; attempt: string; back: string; expiresAt: number };

const key = (tenantId: string) => `harvest:blog-connect:${tenantId}`;
function read(tenantId: string): Pending | null {
  try {
    const pending = JSON.parse(sessionStorage.getItem(key(tenantId)) ?? "null") as Pending | null;
    return pending && pending.expiresAt > Date.now() ? pending : null;
  } catch { return null; }
}
const forget = (tenantId: string) => { try { sessionStorage.removeItem(key(tenantId)); } catch { /* private mode: nothing was kept */ } };

/** Start a blog sign-in, and finish it when the person is back. */
export function useBlogConnect(tenantId: string, onConnected: (back: string) => void) {
  const t = useTranslations("Blog.external"), request = useRequest(), api = `/api/workspaces/${tenantId}/blog/destinations`;
  const [pending, setPending] = useState<ExternalBlogPlatform | null>(null), [working, setWorking] = useState(false);

  const readBlogs = useCallback(async (connectionId: string) => {
    const result = await request(`${api}/${connectionId}`, { method: "POST", body: {} });
    if (!result.ok) notify.error(result.error);
    return result.ok;
  }, [api, request]);

  const finish = useCallback(async (quiet: boolean) => {
    const waiting = read(tenantId);
    if (!waiting) { setPending(null); return; }
    setWorking(true);
    const result = await request<{ status: "pending" | "authorized"; connectionId?: string }>(api, { method: "POST", body: { action: "finish", attempt: waiting.attempt } });
    if (result.ok && result.data.status === "authorized") {
      forget(tenantId);
      await readBlogs(result.data.connectionId!);
      setPending(null); setWorking(false);
      notify.success(t("connected", { blog: platformLabels[waiting.platform] }));
      onConnected(waiting.back);
      return;
    }
    setPending(waiting.platform); setWorking(false);
    if (quiet) return;
    notify.error(result.ok ? t("notYet", { blog: platformLabels[waiting.platform] }) : result.error);
  }, [api, tenantId, request, readBlogs, onConnected, t]);

  // Back from the blog's sign-in page: confirm once without being asked. A second confirmation of the same sign-in would be refused.
  const asked = useRef(false);
  useEffect(() => { if (asked.current) return; asked.current = true; void Promise.resolve().then(() => finish(true)); }, [finish]);

  const start = useCallback(async (platform: ExternalBlogPlatform, back: string) => {
    setWorking(true);
    const result = await request<{ url: string; attempt: string; expiresAt: string }>(api, { method: "POST", body: { action: "start", platform } });
    if (!result.ok) { notify.error(result.error); setWorking(false); return; }
    try {
      sessionStorage.setItem(key(tenantId), JSON.stringify({ platform, attempt: result.data.attempt, back, expiresAt: Date.parse(result.data.expiresAt) } satisfies Pending));
    } catch { notify.error(t("cannotKeep")); setWorking(false); return; }
    window.location.assign(result.data.url);
  }, [api, tenantId, request, t]);

  return { pending, working, start, finish: () => finish(false), readBlogs };
}
