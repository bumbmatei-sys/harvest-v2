/** U07-04: the course offered to a learner who finishes this one. Shared Card and NativeSelect on a computer, a list in the builder's drawer on a phone; saved at once. */
"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SheetClose } from "@/components/ui/sheet";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

type Data = { nextId: string | null; choices: { id: string; title: string }[] };
export type NextCourse = { data: Data | null; busy: boolean; choose: (nextId: string | null) => Promise<void> };

/** The course's choice and the ministry's other courses; nothing is read while `itemId` is null. */
export function useNextCourse(tenantId: string, itemId: string | null): NextCourse {
  const request = useRequest(), url = `/api/workspaces/${tenantId}/catalog/${itemId}/next`;
  const [data, setData] = useState<Data | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!itemId) return;
    let live = true;
    void request<Data>(url, { method: "GET" }).then((result) => { if (live && result.ok) setData(result.data); });
    return () => { live = false; };
  }, [request, url, itemId]);
  async function choose(nextId: string | null) {
    const before = data!;
    setData({ ...before, nextId }); setBusy(true);
    const result = await request(url, { method: "PUT", body: { nextId } });
    setBusy(false);
    if (!result.ok) { setData(before); notify.error(result.error); }
  }
  return { data, busy, choose };
}

/** A page of cards: one select. No other course: no card. */
export function NextCourseCard({ next }: { next: NextCourse }) {
  const t = useTranslations("Catalog.nextCourse"), { data } = next;
  if (!data?.choices.length) return null;
  return <Card className="gap-3" data-next-course=""><CardHeader><CardTitle><h3 className="text-base font-semibold">{t("title")}</h3></CardTitle></CardHeader>
    <CardContent className="[&>[data-slot=native-select-wrapper]]:w-full"><NativeSelect aria-label={t("title")} className="min-h-11 w-full lg:min-h-9" disabled={next.busy} value={data.nextId ?? ""} onChange={(event) => void next.choose(event.target.value || null)}>
      <NativeSelectOption value="">{t("none")}</NativeSelectOption>
      {data.choices.map((course) => <NativeSelectOption key={course.id} value={course.id}>{course.title}</NativeSelectOption>)}
    </NativeSelect></CardContent></Card>;
}

/** A phone's drawer: the courses as a list with a check on the chosen one, and Done. */
export function NextCourseList({ next }: { next: NextCourse }) {
  const t = useTranslations("Catalog.nextCourse"), { data } = next;
  if (!data) return null;
  return <div className="grid gap-3" data-next-course="" data-density="comfortable">
    <ul role="radiogroup" aria-label={t("title")} className="divide-y">{[{ id: "", title: t("none") }, ...data.choices].map((course) => { const on = (data.nextId ?? "") === course.id; return <li key={course.id || "none"}>
      <button type="button" role="radio" aria-checked={on} disabled={next.busy} onClick={() => void next.choose(course.id || null)}
        className="flex min-h-12 w-full items-center gap-3 py-2 text-start text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="min-w-0 flex-1 break-words">{course.title}</span>{on && <Check aria-hidden="true" className="size-4 shrink-0" />}</button></li>; })}</ul>
    <SheetClose asChild><Button type="button" className="h-12 w-full rounded-full bg-foreground text-background hover:bg-foreground/90">{t("done")}</Button></SheetClose>
  </div>;
}
