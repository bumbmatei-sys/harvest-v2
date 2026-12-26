import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TeamJoinScreen } from "@/components/platform/team-join-screen";
import { optionalSession } from "@/server/page-session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

// The invitation link. Nothing is looked up until the person presses the button, so opening the address tells nothing.
export default async function TeamJoinPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite } = await searchParams;
  if (!invite || !/^[A-Za-z0-9_-]{20,100}$/.test(invite)) notFound();
  if (!(await optionalSession().catch(() => null))) redirect(`/sign-in?next=${encodeURIComponent(`/platform/join?invite=${invite}`)}`);
  return <TeamJoinScreen invite={invite} />;
}
