"use client";
import { Settings2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { requestCustomizeHome } from "./customize-home-event";

/** Desktop Home's small way into Customize Home (the sheet lives in the Home body, which listens for this request). */
export function CustomizeHomeButton() {
  const t = useTranslations("PersonalHome.body");
  return <Button type="button" variant="ghost" className="min-h-11" onClick={requestCustomizeHome}><Settings2 aria-hidden="true" />{t("customizeHome")}</Button>;
}
