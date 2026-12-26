"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { hostSignInAgain, isSamePerson, signedInUser } from "@/lib/session-held";

/** The window that holds a request while the person signs in again in another tab. It notices them coming back by itself. */
export function SignInAgainHost() {
  const t = useTranslations("SignInAgain");
  const [open, setOpen] = useState(false), [other, setOther] = useState(false);
  const answer = useRef<((back: boolean) => void) | null>(null);
  function close(back: boolean) { setOpen(false); setOther(false); answer.current?.(back); answer.current = null; }
  useEffect(() => {
    hostSignInAgain(() => new Promise<boolean>((done) => { answer.current = done; setOpen(true); }));
    return () => hostSignInAgain(null);
  }, []);
  useEffect(() => {
    if (!open) return;
    let live = true;
    const check = async () => {
      const id = await signedInUser();
      if (!live || !id) return;
      // Someone else signed in: nothing of this page is sent in their name.
      if (await isSamePerson(id)) close(true); else setOther(true);
    };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    const every = window.setInterval(check, 3000);
    return () => { live = false; window.removeEventListener("focus", check); document.removeEventListener("visibilitychange", check); window.clearInterval(every); };
  }, [open]);
  return <AlertDialog open={open} onOpenChange={(next) => { if (!next) close(false); }} backCloses={false}>
    <AlertDialogContent>
      <AlertDialogHeader className="sm:place-items-center! sm:text-center!"><AlertDialogTitle>{t("title")}</AlertDialogTitle>
        <AlertDialogDescription>{t(other ? "otherAccount" : "stays")}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter className="sm:justify-center">
        <AlertDialogCancel size="responsive" className="rounded-full!">{t("notNow")}</AlertDialogCancel>
        <Button asChild size="responsive" className="rounded-full!"><a href="/sign-in" target="_blank" rel="noopener">{t("signIn")}</a></Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
