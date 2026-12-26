import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PublicFrame } from "@/components/connect/public-frame";
import { StopEmails } from "@/components/newsletter/stop-emails";
import { newsletterPublicEnabled } from "@/server/newsletter";

// The page the unsubscribe link in an email opens. It reads nothing on the server and changes nothing on open: the token is in the URL
// fragment, and only the button stops the emails. No sign-in.
export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("NewsletterForms.unsubscribe"))("pageTitle"), referrer: "no-referrer", robots: { index: false, follow: false } };
}

export default function StopEmailsPage() {
  if (!newsletterPublicEnabled()) notFound();
  return <PublicFrame personal notice={false} headerClassName="hidden" mainClassName="flex min-h-dvh flex-col justify-center py-10"><StopEmails /></PublicFrame>;
}
