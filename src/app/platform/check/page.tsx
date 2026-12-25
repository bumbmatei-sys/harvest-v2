import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SecondCheckScreen } from "@/components/platform/second-check-screen";
import { getDb } from "@/db/client";
import { optionalSession } from "@/server/page-session";
import { secondCheckState } from "@/server/platform/second-check";
import { staffRole } from "@/server/platform/staff";
import { staffMetadata } from "@/server/platform/staff-metadata";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> { return staffMetadata(true, async () => (await getTranslations("StaffCheck"))("pageTitle")); }

// Set up or pass the second check, then go on to `next` (only a Harvest team address). Everyone who is not staff gets the neutral 404.
export default async function StaffCheckPage({ searchParams }: { searchParams: Promise<{ next?: string; setup?: string }> }) {
  const session = await optionalSession().catch(() => null);
  if (!session || !(await staffRole(getDb(), session.user.id).catch(() => null))) notFound();
  const { next, setup } = await searchParams;
  const state = await secondCheckState(getDb(), { userId: session.user.id, sessionId: session.session.id, email: session.user.email });
  return <SecondCheckScreen next={next && /^\/platform(\/[a-z-]+)*$/.test(next) ? next : "/platform"}
    passkey={state.passkey} authenticator={state.authenticator} signedInFresh={state.signedInFresh}
    setup={setup && /^[A-Za-z0-9_-]{20,100}$/.test(setup) ? setup : undefined} />;
}
