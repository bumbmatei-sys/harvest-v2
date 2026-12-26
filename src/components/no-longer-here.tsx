"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Illustration } from "@/components/illustration/illustration";
import { ministryNameKey } from "@/components/remember-ministry";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { personalHomePath } from "@/lib/ministry-landing";

const none = () => () => {};
/** A ministry this tab had open and the person is no longer in says so, with one way on; anyone else gets the page's own refusal. */
export function NoLongerHere({ tenantId, children }: { tenantId: string; children: React.ReactNode }) {
  const t = useTranslations("NoLongerHere");
  const name = useSyncExternalStore(none, () => { try { return sessionStorage.getItem(ministryNameKey(tenantId)); } catch { return null; } }, () => null);
  if (!name) return children;
  return <Empty className="border border-solid bg-card py-16" data-no-longer-here=""><EmptyHeader>
    <EmptyMedia><Illustration name="noAccess" /></EmptyMedia>
    <EmptyTitle><h1>{t("title", { name })}</h1></EmptyTitle>
  </EmptyHeader><EmptyContent><Button size="responsive" asChild><Link href={personalHomePath}>{t("home")}</Link></Button></EmptyContent></Empty>;
}
