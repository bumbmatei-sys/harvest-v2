"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Compass } from "lucide-react";
import type { DiscoverCard } from "@/server/discover/public";
import { EmptyState } from "@/components/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { CommunityRows, ProductRows, useSaveControl } from "@/components/discover/discover-rows";
import { ListingCard } from "@/components/discover/listing-card";
import { listingPrice, saveKey } from "@/lib/discover-ui";
import { authorCards, type AuthorItem } from "@/lib/creator-page";

/**
 * A creator's public listings: a compact grid of two or three columns from 1024px (smaller covers), rows on a phone (the same Discover rows without the save bookmark), and Load more for the next page of the
 * same tab. Each card links to its own public page; a card never carries a price beyond its own Free or Paid label, a member or an enrolment.
 */
export function CreatorListings({ tenant, type, initial, next: initialNext, author, saves }: { tenant: string; type: DiscoverCard["type"] | null; initial: DiscoverCard[]; next: string | null;
  /** On an author page: the author whose next page Load more reads (the author route's own cursor), and the name their cards carry. */
  author?: { id: string; name: string };
  /** While Discover is open: the viewer's saves, so the phone rows carry the Discover bookmark (FA-5). Without it the rows have none. */
  saves?: { keys: readonly string[]; signedIn: boolean; signInHref: string } }) {
  const t = useTranslations("Creator"), d = useTranslations("DiscoverScreens");
  const { control, failed: saveFailed } = useSaveControl(saves?.keys ?? [], saves?.signedIn ?? false, saves?.signInHref ?? "/sign-in");
  const rowControl = saves ? control : undefined;
  const [items, setItems] = useState(initial), [next, setNext] = useState(initialNext), [state, setState] = useState<"idle" | "loading" | "failed">("idle");
  async function more() {
    if (!next) return;
    setState("loading");
    try {
      const address = author ? `/api/public/ministries/${tenant}/authors/${encodeURIComponent(author.id)}?${new URLSearchParams({ after: next })}`
        : `/api/public/ministries/${tenant}/page?${new URLSearchParams({ ...(type ? { type } : {}), cursor: next })}`;
      const response = await fetch(address, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("LOAD");
      const body = (await response.json()) as { items: unknown[]; next: string | null };
      const page = { items: author ? authorCards(body.items as AuthorItem[], author.name) : (body.items as DiscoverCard[]), next: body.next };
      setItems((current) => [...current, ...page.items.filter((item) => !current.some((existing) => saveKey(existing) === saveKey(item)))]);
      setNext(page.next); setState("idle");
    } catch { setState("failed"); }
  }
  if (items.length === 0) return <EmptyState illustration="emptyCommunity" icon={Compass} title={t("emptyTitle")} />;
  const people = items.filter((item) => item.type === "community"), rest = items.filter((item) => item.type !== "community");
  return <div className="space-y-6">
    {/* Phone (prototype creator page): "A place to belong" and "From this creator", each a titled list of the Discover rows. */}
    <div className="space-y-6 lg:hidden" data-creator-phone="">
      {saveFailed && <Alert variant="destructive" role="alert"><AlertDescription>{d("phone.saveFailed")}</AlertDescription></Alert>}
      {people.length > 0 && <section aria-labelledby="creator-belong" className="space-y-3">
        <h2 id="creator-belong" className="text-sm font-normal text-muted-foreground">{t("belong")}</h2>
        <CommunityRows items={people} control={rowControl} />
      </section>}
      {rest.length > 0 && <section aria-labelledby="creator-from" className="space-y-3">
        <h2 id="creator-from" className="text-sm font-normal text-muted-foreground">{t("fromCreator")}</h2>
        <ProductRows items={rest} control={rowControl} />
      </section>}
    </div>
    <ul className="hidden gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-3" data-creator-grid="">
      {items.map((item) => <li key={saveKey(item)} className="min-w-0">
        <ListingCard headingLevel={2} className="[&_figure]:aspect-[5/2]" item={{ ...item, price: item.free ? null : listingPrice(item, d("free")) }} />
      </li>)}
    </ul>
    {state === "failed" && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{d("loadFailed")}
      <Button type="button" variant="outline" size="responsive" onClick={() => void more()}>{d("retry")}</Button></AlertDescription></Alert>}
    {next && state !== "failed" && <Button type="button" variant="outline" size="responsive" className="w-full rounded-full lg:w-auto" disabled={state === "loading"} onClick={() => void more()}>
      {state === "loading" ? <><Spinner decorative />{d("loadingMore")}</> : d("loadMore")}</Button>}
  </div>;
}
