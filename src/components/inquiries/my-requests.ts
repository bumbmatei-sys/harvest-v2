"use client";

import { useCallback, useEffect, useState } from "react";
import type { MyInquiries, SentRequest } from "@/lib/inquiries";

/** What the person asked churches, newest first, with a way to take one back. */
export function useMyRequests() {
  const [requests, setRequests] = useState<SentRequest[]>([]);
  const load = useCallback(async () => {
    const response = await fetch("/api/account/inquiries", { cache: "no-store" }).catch(() => null);
    if (response?.ok) setRequests((await response.json() as MyInquiries).sent);
  }, []);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  const withdraw = useCallback(async (id: string) => {
    const response = await fetch(`/api/account/inquiries/${id}`, { method: "DELETE" }).catch(() => null);
    await load();
    return Boolean(response?.ok);
  }, [load]);
  return { requests, reload: load, withdraw };
}
