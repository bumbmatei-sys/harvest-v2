/** The church's directory listing inside Settings (U05 with U06): U06's own card, read through its API. No kit code of its own. */
"use client";
import { useEffect, useState } from "react";
import { ChurchListingCard } from "@/components/churches/church-listing-card";
import { useRequest } from "@/hooks/use-request";
import type { ChurchListing } from "@/server/church-directory";

/** Nothing is drawn where the directory is closed or the person may not read the listing. `stamp` changes when the profile was saved, to read again. */
export function ChurchListingSection({ tenantId, owner, stamp }: { tenantId: string; owner: boolean; stamp: string }) {
  const request = useRequest(), [listing, setListing] = useState<(ChurchListing & { help?: string | null }) | null>(null);
  useEffect(() => {
    let live = true;
    void request<ChurchListing & { help?: string | null }>(`/api/workspaces/${tenantId}/church-directory`, { method: "GET" }).then((result) => { if (live && result.ok) setListing(result.data); });
    return () => { live = false; };
  }, [tenantId, request, stamp]);
  if (!listing) return null;
  return <div className="mb-3" data-church-listing-section=""><ChurchListingCard key={JSON.stringify(listing)} tenantId={tenantId} initial={listing} owner={owner} help={listing.help} settings /></div>;
}
