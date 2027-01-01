"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRequest } from "@/hooks/use-request";
import { useSettingsAutosave } from "@/hooks/use-settings-autosave";
import { useUnsavedGuard } from "@/components/settings/settings-unsaved";
import { holdBackLocations, sendableDraft } from "@/lib/ministry-page-sendable";
import { locationIssues, pageIssues, saveBody, toDraft, logoChanged, type ImageField, type MinistryPageDraft, type MinistryPageRead, type TextField, type Visibility } from "@/lib/ministry-page";

export type MinistryPageState = { status: "loading" } | { status: "error" } | { status: "ready"; draft: MinistryPageDraft; read: MinistryPageRead; conflict: boolean; imageUrls: Record<ImageField, string | null> };
const imageUrl = (read: MinistryPageRead, field: ImageField) => typeof read.fields[field] === "string" ? `${read.fields[field]}?v=${read.version}` : null;

/**
 * The ministry page (profile fields, images, locations) for the Settings screens: loaded once, edited as a draft and saved by itself as the one whole-page PUT the
 * server expects (one version for the profile and its locations). A page changed elsewhere is never overwritten: the screen offers a reload. The ministry's name
 * is `workspaces.name`; `canonicalName` fills an empty page name so publishing keeps a public name, and `rename` keeps the draft and its version in step with a rename; a public name chosen
 * on the profile stays.
 */
export function useMinistryPage(tenantId: string, owner: boolean, canonicalName: string) {
  const router = useRouter(), request = useRequest(), endpoint = `/api/workspaces/${tenantId}/profile`;
  const [state, setState] = useState<MinistryPageState>({ status: "loading" }), [attempt, setAttempt] = useState(0);
  const draftRef = useRef<MinistryPageDraft | null>(null), readRef = useRef<MinistryPageRead | null>(null), versionRef = useRef(0);
  const urls = (read: MinistryPageRead) => ({ logo: imageUrl(read, "logo"), cover: imageUrl(read, "cover") });
  // Held in a ref: a rename changes the name, and that must not load the page again (the reload would replace a draft holding unsaved typing).
  const nameRef = useRef(canonicalName);
  useEffect(() => { nameRef.current = canonicalName; }, [canonicalName]);
  // Whether the public name was someone's own choice when the page was opened: then no rename from here touches it.
  const chosenRef = useRef(false);
  const apply = useCallback((read: MinistryPageRead) => {
    const draft = toDraft(read);
    // The name read with the profile, not the one the page was opened with: a rename elsewhere may have moved both since.
    nameRef.current = read.ministryName ?? nameRef.current;
    chosenRef.current = draft.text.name.value !== "" && draft.text.name.value !== nameRef.current;
    if (!draft.text.name.value) draft.text.name.value = nameRef.current;
    draftRef.current = draft; readRef.current = read; versionRef.current = read.version;
    setState({ status: "ready", draft, read, conflict: false, imageUrls: urls(read) });
  }, []);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await request<MinistryPageRead>(endpoint, { method: "GET" });
      if (cancelled) return;
      if (result.ok) apply(result.data); else setState({ status: "error" });
    })();
    return () => { cancelled = true; };
  }, [endpoint, attempt, request, apply]);

  // The queued value only says that something changed: what is sent is the draft as it is when the request leaves, so it never carries an id an earlier save replaced.
  const putting = useRef(false);
  // A rename moves the page's version too, so a save and a rename of this screen take turns.
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const auto = useSettingsAutosave<MinistryPageDraft>(async (_, leaving) => {
    if (!leaving) await line.current;
    const read = readRef.current, draft = draftRef.current;
    if (!read || !draft) return true;
    const sending = sendableDraft(draft, read);
    // Leaving with a save still on its way: this one follows it, so it names the version that one is making. The server refuses it if it is not.
    const version = versionRef.current + (leaving && putting.current ? 1 : 0);
    if (pageIssues(sending, version).length) return true; // nothing sendable yet; the screen says it is not saved
    const unchanged = owner ? undefined : toDraft(read);
    putting.current = true;
    const sent = request<{ published: boolean; version: number }>(endpoint, { method: "PUT", body: saveBody(sending, version, unchanged), keepalive: true });
    line.current = sent.catch(() => undefined);
    const result = await sent;
    if (leaving) return result.ok;
    putting.current = false;
    if (result.ok) versionRef.current = result.data.version;
    if (!result.ok) {
      if (result.status === 409) setState((current) => current.status === "ready" ? { ...current, conflict: true } : current);
      return false;
    }
    const fresh = await request<MinistryPageRead>(endpoint, { method: "GET" });
    if (fresh.ok) {
      readRef.current = fresh.data; versionRef.current = fresh.data.version;
      // A changed picture shows at once in the header and the switchers.
      if (logoChanged(read, fresh.data)) router.refresh();
      // The server may have re-created a location (a save sent without its id replaces it) and gives a new one its id only now: line every draft location up with what is
      // stored. One whose id still exists keeps it; a new or replaced one takes the stored location with the same name, street and city that no other draft location holds.
      const stored = new Set(fresh.data.locations.map((f) => f.id)), taken = new Set(draftRef.current?.locations.flatMap((l) => l.id && stored.has(l.id) ? [l.id] : []));
      // Matched on what was sent for it: more may have been typed since.
      const claim = (now: MinistryPageDraft["locations"][number]) => { const l = sending.locations.find((sent) => sent.key === now.key) ?? now; return fresh.data.locations.find((f) => !taken.has(f.id) && f.name === l.name.trim() && f.address1 === l.address1.trim() && f.city === l.city.trim()); };
      if (draftRef.current) draftRef.current = { ...draftRef.current, locations: draftRef.current.locations.map((l) => {
        if (l.id && stored.has(l.id)) return l;
        const match = claim(l);
        if (match) taken.add(match.id);
        return match ? { ...l, id: match.id } : { ...l, id: undefined };
      }) };
      setState((current) => current.status === "ready" ? { ...current, read: fresh.data, draft: draftRef.current ?? current.draft, imageUrls: urls(fresh.data) } : current);
    }
    return true;
  });
  // Set after dropping a location that was never stored: nothing changed there, so the screen claims nothing until the next edit.
  const [quiet, setQuiet] = useState(false);
  const edit = useCallback((change: (draft: MinistryPageDraft) => MinistryPageDraft, immediate = false) => {
    const current = draftRef.current;
    if (!current) return;
    const next = change(current);
    draftRef.current = next;
    setQuiet(false);
    setState((s) => s.status === "ready" ? { ...s, draft: next } : s);
    auto.schedule(next);
    if (immediate) auto.flush();
  }, [auto]);
  const setText = useCallback((field: TextField, patch: Partial<{ value: string; visibility: Visibility }>, immediate = false) =>
    edit((d) => ({ ...d, text: { ...d.text, [field]: { ...d.text[field], ...patch } } }), immediate), [edit]);
  const setImage = useCallback((field: ImageField, patch: Partial<{ value: string | null; visibility: Visibility }>, url?: string | null) => {
    edit((d) => ({ ...d, images: { ...d.images, [field]: { ...d.images[field], ...patch } } }), true);
    if (url !== undefined) setState((s) => s.status === "ready" ? { ...s, imageUrls: { ...s.imageUrls, [field]: url } } : s);
  }, [edit]);
  /**
   * The ministry renamed from this screen: `ask` sends it and returns the answer, or null when refused. The page's version is taken on only when this screen
   * held the one from just before, so a screen that was already behind a colleague's change is still refused.
   */
  const rename = useCallback((value: string, ask: (keepPublicName: boolean) => Promise<{ profileVersion?: { before: number; after: number } } | null>) => {
    const done = line.current.then(async () => {
      // Read before asking: the page refreshes with the new name while the answer is on its way.
      const previous = nameRef.current;
      const answer = await ask(chosenRef.current);
      if (!answer) return false;
      if (answer.profileVersion && versionRef.current === answer.profileVersion.before) versionRef.current = answer.profileVersion.after;
      nameRef.current = value;
      // The draft's name follows only while it was the ministry's own: this draft is saved whole, and would overwrite a chosen one.
      if (!chosenRef.current && draftRef.current?.text.name.value === previous) setText("name", { value });
      return true;
    });
    line.current = done.catch(() => undefined);
    return done;
  }, [setText]);
  /**
   * Leaving a location unfinished gives up what was typed: a new one goes, a stored one reads as it is stored. Nothing is sent for it (what is stored already
   * reads so: saves hold an unfinished location back).
   */
  const discardLocation = useCallback((key: string) => {
    const read = readRef.current, draft = draftRef.current, current = draft?.locations.find((location) => location.key === key);
    if (!read || !draft || !current || Object.keys(locationIssues(current)).length === 0) return;
    const next = { ...draft, locations: holdBackLocations(draft.locations, read, key) };
    draftRef.current = next;
    setState((s) => s.status === "ready" ? { ...s, draft: next } : s);
    setQuiet(!current.id);
  }, []);
  const incomplete = state.status === "ready" && pageIssues(state.draft, state.read.version).length > 0;
  useUnsavedGuard(incomplete || auto.state === "error");
  return { state, edit, setText, rename, setImage, discardLocation, quiet, flush: auto.flush, saving: incomplete ? "incomplete" as const : auto.state, reload: () => { setState({ status: "loading" }); setAttempt((value) => value + 1); } };
}
