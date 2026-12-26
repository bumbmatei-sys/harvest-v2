"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { notify } from "@/lib/toast";

/** The dock's pins: shown at once, and put back to the last saved order, with a notice, when saving fails. */
export function useDockFavorites<T extends readonly string[] | null>(initial: T, put: (ids: string[]) => Promise<Response>) {
  const t = useTranslations("ComponentsForm");
  const [saved, setSaved] = useState<readonly string[] | null>(initial);
  const kept = useRef<readonly string[] | null>(initial), latest = useRef(0);
  const loaded = (ids: readonly string[] | null) => { kept.current = ids; setSaved(ids); };
  const change = (ids: string[]) => {
    const turn = ++latest.current;
    setSaved(ids);
    // A later change owns what is shown: an older answer only records what the server kept.
    void put(ids).then((response) => { if (!response.ok) throw new Error(); kept.current = ids; })
      .catch(() => { if (turn !== latest.current) return; setSaved(kept.current); notify.error(t("couldNotSave")); });
  };
  return { saved, loaded, change };
}
