"use client";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useRequest } from "@/hooks/use-request";
import { uploadCatalogFile } from "@/components/catalog/catalog-file-picker";
import { coverMimes } from "@/lib/forum";
import { albumLimits, type Album, type AlbumPhoto } from "@/lib/blog-album";

/**
 * An article's album as its editor keeps it: every change is saved at once, apart from the article's own save. Photos are re-encoded on the device (the
 * location goes) before they are uploaded, and the server checks the bytes again. A published or scheduled article answers a new photo with the names
 * question; `asking` holds that save until the person answers.
 */
export function useAlbum(tenantId: string, postId: string) {
  const t = useTranslations("Blog.album"), request = useRequest();
  const api = `/api/workspaces/${tenantId}/blog/posts/${postId}/album`;
  const [album, setAlbum] = useState<Album | null>(null), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [asking, setAsking] = useState<AlbumPhoto[] | null>(null);
  useEffect(() => {
    let live = true;
    void request<Album>(api, { method: "GET" }).then((r) => { if (live && r.ok) setAlbum(r.data); });
    return () => { live = false; };
  }, [api, request]);
  const save = useCallback(async (photos: AlbumPhoto[], namesChecked = false) => {
    setError("");
    setAlbum((current) => current && { ...current, photos });
    const result = await request<Album>(api, { method: "PUT", body: { photos: photos.map(({ fileId, caption }) => ({ fileId, caption })), ...(namesChecked ? { namesChecked: true } : {}) } });
    if (result.ok) { setAlbum(result.data); setAsking(null); return true; }
    if (result.details?.reason === "names_question") { setAsking(photos); return false; }
    setError(result.error);
    const again = await request<Album>(api, { method: "GET" });
    if (again.ok) setAlbum(again.data);
    return false;
  }, [api, request]);
  async function add(files: File[]) {
    if (!album) return;
    setError("");
    const room = albumLimits.photos - album.photos.length, chosen = files.slice(0, Math.max(0, room)), added: AlbumPhoto[] = [];
    let problem = files.length > room ? t("full", { count: albumLimits.photos }) : "";
    for (const [index, file] of chosen.entries()) {
      setBusy(t("uploading", { position: index + 1, count: chosen.length }));
      const outcome = await uploadCatalogFile(request, tenantId, file, { accept: coverMimes, publicPicture: true, onStage: () => undefined, onProgress: () => undefined });
      if (outcome.ok) added.push({ fileId: outcome.id, caption: "", name: file.name });
      else problem = t("refused", { name: file.name });
    }
    if (added.length) await save([...album.photos, ...added]);
    setBusy("");
    if (problem) setError(problem);
  }
  return { album, busy, error, add, save, asking, answer: (yes: boolean) => { if (yes && asking) return save(asking, true); setAsking(null); return Promise.resolve(false); } };
}
export type AlbumState = ReturnType<typeof useAlbum>;
