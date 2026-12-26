"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";

/** The album's top bar on a phone: back to serving, then the album and its trip in the middle. */
export function TripAlbumHeader({ name }: { name: string }) {
  const t = useTranslations("Blog.team"), router = useRouter();
  return <div className="phone-header-curve phone-header-pin w-full lg:hidden"><h1 className="sr-only">{t("title")}</h1>
    <PhoneDetailHeader strong title={t("title")} subtitle={name} backLabel={t("back")} onBack={() => router.push("/account/serving")} testId="trip-album-header" /></div>;
}
