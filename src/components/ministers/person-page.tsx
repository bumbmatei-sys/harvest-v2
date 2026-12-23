"use client";

import { MinisterCard, type MinisterCardData } from "@/components/ministers/minister-card";
import type { PublicPerson } from "@/server/public-address";

/** A person's page at /@handle: the directory's card for a signed-out visitor. No photo, denomination, contact detail or exact place. */
export function PersonPage({ person }: { person: PublicPerson }) {
  const minister = { ...person, photo: null, denomination: null, denominationOther: null } as MinisterCardData;
  return <main className="mx-auto min-h-dvh w-full max-w-xl px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]" data-person-page="">
    <h1 className="sr-only">{person.displayName}</h1>
    <MinisterCard minister={minister} />
  </main>;
}
