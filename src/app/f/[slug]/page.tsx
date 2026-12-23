import { getTranslations } from "next-intl/server";
import { HostedForm } from "@/components/forms/hosted-form";

// The visitor's form page. It carries no data of its own: the form is fetched from the hosted forms server (/api/f/[slug]), which answers the same 404
// for anything missing, unpublished, retired or not served in this environment (production), and the page then says only that it is not available.
export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const t = await getTranslations("HostedForm");
  return { title: t("pageTitle"), robots: { index: false, follow: false } };
}

export default async function FormPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // The whole address follows the visitor's device, light or dark.
  const script = "(function(){var d=document.documentElement,m=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';d.dataset.theme=m;d.classList.toggle('dark',m==='dark')})()";
  return <main id="main-content" className="relative"><script dangerouslySetInnerHTML={{ __html: script }} /><HostedForm slug={slug} /></main>;
}
