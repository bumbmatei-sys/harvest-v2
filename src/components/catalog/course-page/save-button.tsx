/** Harvest-owned: Save on the course page, with Discover's own saving (/api/discover/saves). Installed shadcn Button; no kit code. */
"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

const look = "shadow-soft min-h-11 w-full rounded-full bg-card";

/** Signed out it goes to sign-in and comes back to `?save=1`, which saves once. */
export function CourseSaveButton({ id, saved: initial, signInHref, type = "course" }: { id: string; saved: boolean; /** What Discover lists it as. */ type?: "course" | "product"; /** Set for a visitor only. */ signInHref: string | null }) {
  const t = useTranslations("CoursePage");
  const [saved, setSaved] = useState(initial), [failed, setFailed] = useState(false);
  const asked = useRef(false);
  // One request after another, so a quick second tap never overtakes the first; the last tap is what stays.
  const wanted = useRef(initial), stored = useRef(initial), queue = useRef<Promise<void>>(Promise.resolve());
  function set(value: boolean) {
    wanted.current = value; setSaved(value); setFailed(false);
    queue.current = queue.current.then(async () => {
      if (wanted.current !== value || stored.current === value) return;
      try {
        const response = await fetch("/api/discover/saves", { method: value ? "POST" : "DELETE", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ type, id }), keepalive: true });
        if (!response.ok) throw new Error("SAVE");
        stored.current = value;
      } catch { if (wanted.current === value) { wanted.current = stored.current; setSaved(stored.current); setFailed(true); } }
    });
  }
  useEffect(() => {
    if (signInHref || asked.current) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("save") !== "1") return;
    asked.current = true;
    url.searchParams.delete("save");
    window.history.replaceState(null, "", url);
    void Promise.resolve().then(() => set(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on the way back from sign-in
  }, [signInHref]);
  if (signInHref) return <Button asChild variant="outline" className={look}><Link href={signInHref} prefetch={false}><Bookmark aria-hidden="true" />{t("save")}</Link></Button>;
  // The button's own words say its state, so it carries no pressed state beside them; a failed save is also read aloud.
  return <><Button type="button" variant="outline" className={look} onClick={() => set(!saved)} data-course-save="">
    {saved ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}{t(failed ? "saveFailed" : saved ? "saved" : "save")}
  </Button><span role="status" className="sr-only">{failed ? t("saveFailed") : ""}</span></>;
}
