import { useTranslations } from "next-intl";
import Link from "next/link";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle, EmptyDescription, EmptyContent } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/illustration/illustration";
export function AccessState({ missing = false, href = "/", kind = "person" }: { missing?: boolean; href?: string; kind?: "person" | "company" | "deal" | "import" }) {
  const t = useTranslations("ComponentsAccessState");
  return <Empty className="border border-solid bg-card py-16"><EmptyHeader>
    <EmptyMedia><Illustration name={missing ? "notFound" : "noAccess"} /></EmptyMedia>
    <EmptyTitle><h1>{missing ? kind === "company" ? t("companyNotFound") : kind === "deal" ? t("dealNotFound") : kind === "import" ? t("importNotFound") : t("contactNotFound") : t("workspaceAccessDenied")}</h1></EmptyTitle>
    <EmptyDescription>{missing ? kind === "company" ? t("thisCompanyIsNotAvailableInThisWorkspace") : kind === "deal" ? t("thisDealIsNotAvailableInThisWorkspace") : kind === "import" ? t("thisImportIsNotAvailableInThisWorkspace") : t("thisContactIsNotAvailableInThisWorkspace") : t("yourAccountDoesnTHaveAccessToThis")}</EmptyDescription>
    </EmptyHeader><EmptyContent><Button variant="outline" size="responsive" asChild><Link href={href}>{missing ? kind === "company" ? t("backToCompanies") : kind === "deal" ? t("backToPipelines") : kind === "import" ? t("backToImports") : t("backToContacts") : t("backToMinistry")}</Link></Button></EmptyContent>
  </Empty>;
}
