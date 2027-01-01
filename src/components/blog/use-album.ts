"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { arrayMove } from "@dnd-kit/sortable";
import { useRequest } from "@/hooks/use-request";
import { useUploadSentence } from "@/components/catalog/use-upload-sentence";
import { uploadCatalogFile } from "@/lib/stored-upload";
import { albumLimits, type Album, type AlbumPhoto } from "@/lib/blog-album";

/** One change to the list. It is applied to whatever is stored when its turn comes, and applying it twice does no harm. */
type Change = (photos: AlbumPhoto[]) => AlbumPhoto[];
const same = (a: AlbumPhoto[], b: AlbumPhoto[]) => a.length === b.length && a.every((photo, index) => photo.fileId === b[index].fileId && photo.caption === b[index].caption);

/**
 * An article's album as its editor keeps it: every change is saved at once, apart from the article's own save. Photos are re-encoded on the device (the
 * location goes) before they are uploaded, and the server checks the bytes again. Saves go one after another, each made from the stored list, and the server
 * refuses one made from an older list. A published or scheduled article answers a new photo with the names question; until the person says yes, the photo is
 * not in the list.
 */
export function useAlbum(tenantId: string, postId: string) {
  const t = useTranslations("Blog.album"), request = useRequest(), sentence = useUploadSentence(true);
  const api = `/api/workspaces/${tenantId}/blog/posts/${postId}/album`;
  const [stored, setStored] = useState<Album | null>(null), [pending, setPending] = useState<Change[]>([]), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [asking, setAsking] = useState<number | null>(null);
  // Captions whose save did not go through, kept so they can be sent again after the field is gone.
  const [unsaved, setUnsaved] = useState<Record<string, string>>({});
  const latest = useRef<Album | null>(null), queue = useRef<Promise<unknown>>(Promise.resolve()), held = useRef<Change | null>(null);
  const keep = useCallback((album: Album) => { latest.current = album; setStored(album); }, []);
  const reload = useCallback(async () => { const result = await request<Album>(api, { method: "GET" }); if (result.ok) keep(result.data); return result.ok; }, [api, keep, request]);
  useEffect(() => {
    let live = true;
    void request<Album>(api, { method: "GET" }).then((r) => { if (live && r.ok) keep(r.data); });
    return () => { live = false; };
  }, [api, keep, request]);
  const run = useCallback(async (change: Change, namesChecked: boolean) => {
    // A list that changed elsewhere (another tab, another person) is read again and the same change made to it.
    for (let attempt = 0; attempt < 3; attempt++) {
      const base = latest.current;
      if (!base) return false;
      const photos = change(base.photos);
      if (same(photos, base.photos)) return true;
      const result = await request<Album>(api, { method: "PUT", body: { rev: base.rev, photos: photos.map(({ fileId, caption }) => ({ fileId, caption })), ...(namesChecked ? { namesChecked: true } : {}) } });
      if (result.ok) { keep(result.data); return true; }
      if (result.details?.reason === "names_question") { held.current = change; setAsking(photos.filter((photo) => !base.photos.some((old) => old.fileId === photo.fileId)).length); return false; }
      if (result.details?.reason === "stale" && attempt < 2 && await reload()) continue;
      setError(result.error);
      await reload();
      return false;
    }
    return false;
  }, [api, keep, reload, request]);
  const change = useCallback((next: Change, namesChecked = false) => {
    setError("");
    setPending((list) => [...list, next]);
    const done = queue.current.then(() => run(next, namesChecked)).finally(() => setPending((list) => list.filter((item) => item !== next)));
    queue.current = done.catch(() => false);
    return done;
  }, [run]);
  const album = useMemo(() => stored && { ...stored, photos: pending.reduce((photos, next) => next(photos), stored.photos) }, [stored, pending]);

  async function add(files: File[]) {
    if (!album) return;
    setError("");
    const room = albumLimits.photos - album.photos.length, chosen = files.slice(0, Math.max(0, room)), added: AlbumPhoto[] = [];
    // Every picture that could not be added is named, not only the last.
    const problems = files.length > room ? [t("full", { count: albumLimits.photos })] : [];
    for (const [index, file] of chosen.entries()) {
      setBusy(t("uploading", { position: index + 1, count: chosen.length }));
      const outcome = await uploadCatalogFile(request, tenantId, file, { publicPicture: true, edge: albumLimits.edge });
      if (outcome.ok) added.push({ fileId: outcome.id, caption: "", name: file.name });
      // What the server said (storage full, today's limit) is what happened; otherwise the reason found on the device, with the file's name.
      // What the server said about the only picture chosen (storage full, today's limit) needs no file name.
      else problems.push(outcome.error && chosen.length === 1 ? outcome.error : t("refused", { name: file.name, reason: sentence(outcome) }));
    }
    if (added.length) await change((photos) => [...photos, ...added.filter((photo) => !photos.some((old) => old.fileId === photo.fileId))].slice(0, albumLimits.photos));
    setBusy("");
    // Kept beside whatever saving the list itself said.
    if (problems.length) setError((said) => [said, ...problems].filter(Boolean).join("\n"));
  }
  /** Puts one photo where another is. */
  function move(fileId: string, to: string) {
    const ids = (album?.photos ?? []).map((photo) => photo.fileId), from = ids.indexOf(fileId), at = ids.indexOf(to);
    if (from < 0 || at < 0) return;
    const order = arrayMove(ids, from, at);
    const place = (photo: AlbumPhoto) => { const index = order.indexOf(photo.fileId); return index < 0 ? order.length : index; };
    void change((photos) => [...photos].sort((a, b) => place(a) - place(b)));
  }
  const caption = useCallback((fileId: string, text: string) => change((photos) => photos.map((photo) => photo.fileId === fileId ? { ...photo, caption: text } : photo)).then((ok) => {
    setUnsaved((held) => { const rest = { ...held }; delete rest[fileId]; return ok ? rest : { ...rest, [fileId]: text }; });
    return ok;
  }), [change]);
  const retryCaptions = () => Object.entries(unsaved).forEach(([fileId, text]) => void caption(fileId, text));
  const remove = (fileId: string) => change((photos) => photos.filter((photo) => photo.fileId !== fileId));
  function answer(yes: boolean) {
    const next = held.current;
    held.current = null;
    setAsking(null);
    return yes && next ? change(next, true) : Promise.resolve(false);
  }
  /** Sets which team photos are in the album, in its turn among the other saves. Answers "names_question" when the article is already public. */
  const chooseTeam = useCallback((chosen: string[], namesChecked = false) => {
    const done = queue.current.then(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const base = latest.current;
        if (!base) return { ok: false as const, error: "" };
        const result = await request<Album>(`/api/workspaces/${tenantId}/blog/posts/${postId}/team-photos`, { method: "PUT", body: { chosen, rev: base.rev, ...(namesChecked ? { namesChecked: true } : {}) } });
        if (result.ok) { keep(result.data); return { ok: true as const }; }
        if (result.details?.reason === "names_question") return { ok: false as const, asks: true };
        if (result.details?.reason === "stale" && attempt < 2 && await reload()) continue;
        return { ok: false as const, error: result.error };
      }
      return { ok: false as const, error: "" };
    });
    queue.current = done.catch(() => false);
    return done;
  }, [keep, postId, reload, request, tenantId]);
  return { album, busy, error, add, move, caption, unsaved, retryCaptions, remove, asking, answer, chooseTeam, reload };
}
export type AlbumState = ReturnType<typeof useAlbum>;
