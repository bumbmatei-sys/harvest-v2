/** Derived from Shadcn UI Kit item list-block13 (premium), registry retrieved 2026-12-06, approved 2026-11-27 (Courses and products: cover, attachments, resources). Local changes: docs/ui-sources.md. */
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  Eye,
} from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Skeleton } from "@/components/ui/skeleton";
import { ResourcesEmpty } from "@/components/catalog/resources-empty";
import { FileViewer } from "@/components/files/file-viewer";
import { ResourceIcon } from "@/components/library/resource-parts";
import { useRequest } from "@/hooks/use-request";
import { fileSize } from "@/lib/catalog";

export type CourseResource = { lessonId: string; lessonTitle: string; fileId: string; name: string; mime: string; size: number; downloadHref: string };
type Loaded = { items: CourseResource[]; at: number };
/** A link is signed for 60 seconds; one older than this is fetched again before the file is read. */
const freshFor = 45_000;
const clock = () => Date.now();

/**
 * The enrolled learner's course files (the files attached to published lessons), in the kit's document list: an icon tile, the name, the lesson and size,
 * and Open, which shows the file inside Harvest (FA-9 in-app viewer: no download link or button). The list is read from the server each time it is
 * shown, never cached: every link is a signed address valid for 60 seconds, and a link older than 45 seconds is fetched again before the file is read.
 * With `lessonId` it shows only that lesson's files and nothing at all when it has none.
 */
export function CourseResources({ slug, lessonId, title }: { slug: string; lessonId?: string; title: string }) {
  const t = useTranslations("CatalogPublic"), format = useFormatter(), request = useRequest();
  const [loaded, setLoaded] = useState<Loaded | null>(null), [error, setError] = useState(""), [viewing, setViewing] = useState<CourseResource | null>(null);
  const live = useRef(true);
  const load = useCallback(async () => {
    const result = await request<{ items: CourseResource[] }>(`/api/catalog/${slug}/resources`, { method: "GET" });
    if (!live.current) return null;
    if (!result.ok) { setError(result.error); return null; }
    const next = { items: result.data.items, at: clock() };
    setError(""); setLoaded(next);
    return next;
  }, [request, slug]);
  useEffect(() => {
    live.current = true;
    const timer = setTimeout(() => void load(), 0);
    return () => { live.current = false; clearTimeout(timer); };
  }, [load]);

  const items = loaded?.items.filter((file) => !lessonId || file.lessonId === lessonId) ?? [];
  const size = (file: CourseResource) => { const { value, unit } = fileSize(file.size); return format.number(value, { style: "unit", unit, unitDisplay: "short" }); };
  /** The file's bytes for the in-app viewer, through its signed link (fetched again when older than `freshFor`). */
  async function bytes(file: CourseResource) {
    const current = loaded && clock() - loaded.at < freshFor ? loaded : await load();
    const href = current?.items.find((item) => item.lessonId === file.lessonId && item.fileId === file.fileId)?.downloadHref;
    const response = href ? await fetch(href, { credentials: "same-origin" }).catch(() => null) : null;
    return response?.ok ? response.blob() : null;
  }

  if (lessonId && (!loaded || items.length === 0) && !error) return null;
  // With nothing to list, the empty state is its own frame: a card around it would be a frame inside a card.
  if (loaded && items.length === 0 && !error) return <div data-course-resources="course"><h2 className="sr-only">{title}</h2><ResourcesEmpty title={t("noResources")} /></div>;
  return (
    <Card data-course-resources={lessonId ? "lesson" : "course"}>
      <CardHeader>
        <CardTitle><h2 className="text-base font-semibold">{title}</h2></CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{error}
          <Button type="button" variant="outline" className="min-h-11 lg:min-h-8" onClick={() => void load()}>{t("retry")}</Button></AlertDescription></Alert>}
        {!loaded && !error && <div className="space-y-3" role="status" aria-busy="true" aria-label={t("loadingResources")}><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>}
        {items.length > 0 && <ul aria-label={title}>
          {items.map((file) => {
            return <li key={`${file.lessonId}:${file.fileId}`} className="border-b last:border-b-0">
              <Item
                size="sm"
                className="flex-wrap rounded-none border-0 px-0"
              >
                <ItemMedia className="bg-muted text-muted-foreground size-8 rounded-md border">
                  <ResourceIcon resource={file} className="size-4" />
                </ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="flex-wrap break-all">
                    {file.name}
                  </ItemTitle>
                  <ItemDescription className="text-xs">
                    {lessonId ? size(file) : t("resourceLine", { lesson: file.lessonTitle, size: size(file) })}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="w-full justify-end sm:w-auto">
                  <Button type="button" variant="outline" size="sm" className="min-h-11 lg:min-h-8" aria-label={t("openNamed", { name: file.name })}
                    onClick={() => setViewing(file)}>
                    <Eye data-icon="inline-start" aria-hidden="true" />
                    {t("open")}
                  </Button>
                </ItemActions>
              </Item>
            </li>;
          })}
        </ul>}
        {viewing && <FileViewer open onOpenChange={(open) => { if (!open) setViewing(null); }} file={viewing} load={() => bytes(viewing)} />}
      </CardContent>
    </Card>
  );
}
