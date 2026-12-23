import { notFound, redirect } from "next/navigation";
import { uuidInput } from "@/lib/contact-input";

/** The old Appearance page: its panel is the Settings pop-up's Appearance section, so a saved link opens that over Home. */
export default async function AppearancePage({ params }: { params: Promise<{ tenantId: string }> }) {
  const { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) notFound();
  redirect(`/workspaces/${tenantId}/home?settings=appearance`);
}
