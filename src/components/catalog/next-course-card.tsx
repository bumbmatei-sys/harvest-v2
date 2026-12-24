/** U07-04: the course offered to a learner who finishes this one. Harvest composition of the shared Card, Field and NativeSelect; saved at once. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

type Data = { nextId: string | null; choices: { id: string; title: string }[] };

export function NextCourseCard({ tenantId, itemId, plain = false }: { tenantId: string; itemId: string; /** Inside a drawer that already carries the title: the select alone. */ plain?: boolean }) {
  const t = useTranslations("Catalog.nextCourse"), request = useRequest(), url = `/api/workspaces/${tenantId}/catalog/${itemId}/next`;
  const [data, setData] = useState<Data | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void request<Data>(url, { method: "GET" }).then((result) => { if (live && result.ok) setData(result.data); });
    return () => { live = false; };
  }, [request, url]);
  // Nothing to choose from: no card on a page of cards.
  if (!data || (!plain && !data.choices.length)) return null;
  async function choose(nextId: string | null) {
    const before = data!;
    setData({ ...before, nextId }); setBusy(true);
    const result = await request(url, { method: "PUT", body: { nextId } });
    setBusy(false);
    if (!result.ok) { setData(before); notify.error(result.error); }
  }
  const select = <NativeSelect aria-label={t("title")} className="min-h-11 w-full lg:min-h-9" disabled={busy} value={data.nextId ?? ""} onChange={(event) => void choose(event.target.value || null)}>
      <NativeSelectOption value="">{t("none")}</NativeSelectOption>
      {data.choices.map((course) => <NativeSelectOption key={course.id} value={course.id}>{course.title}</NativeSelectOption>)}
    </NativeSelect>;
  if (plain) return <div data-next-course="">{select}</div>;
  return <Card className="gap-3" data-next-course=""><CardHeader><CardTitle><h3 className="text-base font-semibold">{t("title")}</h3></CardTitle></CardHeader>
    <CardContent>{select}</CardContent></Card>;
}
