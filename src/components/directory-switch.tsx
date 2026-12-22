import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

/** Churches and ministers are two directories of the personal app: one switch, shown while both are open. */
export async function DirectorySwitch({ current }: { current: "churches" | "ministers" }) {
  const t = await getTranslations("Directories");
  return <nav aria-label={t("label")} className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 lg:max-w-sm">
    {(["churches", "ministers"] as const).map((id) => <Button key={id} asChild variant="ghost" className={id === current ? "min-h-11 bg-background shadow-soft hover:bg-background" : "min-h-11"}>
      <Link href={`/account/${id}`} prefetch={false} aria-current={id === current ? "page" : undefined}>{t(id)}</Link>
    </Button>)}
  </nav>;
}
