"use client";
import { useEffect } from "react";
import { forgetOtherBibleData } from "@/lib/bible/device-store";
import { forgetNotices } from "@/lib/notice-cache";
import { forgetOtherPeople } from "@/lib/offline-files";
import { notePerson } from "@/lib/sign-out-keys";

/** Set in this document once a signed-in page was shown: the sign-in screen then starts a new document (see app/sign-in). */
export const hadPersonFlag = "harvestHadPerson";

/**
 * On every signed-in page, before anything on it reads what the browser kept: if another person was here last, their things go. It sits before the
 * page in the root layout, so its effect runs first.
 */
export function DevicePerson({ id }: { id: string | null }) {
  useEffect(() => {
    if (!id) return;
    (window as unknown as Record<string, boolean>)[hadPersonFlag] = true;
    if (!notePerson(id)) return;
    forgetNotices(); forgetOtherBibleData(id); void forgetOtherPeople(id);
  }, [id]);
  return null;
}
