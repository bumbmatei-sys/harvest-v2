"use client";
/**
 * The + menu's forms (and what they bring to check what is typed) are their own piece, not part of every page's first load: fetched when the page is
 * idle, so they are there if the phone goes offline, and at the press otherwise. A person who asked their phone to save data gets them at the press only.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Spinner } from "@/components/ui/spinner";
import { useIdlePreload } from "@/hooks/use-idle-preload";
import { sharedMessage } from "@/i18n/errors";
import { withWords } from "@/i18n/with-words";
import { notify } from "@/lib/toast";
import type { QuickCreateHost as Forms } from "./quick-create-host";

const load = () => Promise.all([import("./quick-create-host"), import("@/i18n/words/quick-create.generated.json")])
  .then(([module, words]) => withWords(module.QuickCreateHost, words.default));
const ahead = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData ? Promise.resolve() : load();
/** Kept once it has arrived, so the next press opens the form at once. */
let arrived: typeof Forms | undefined;

export function QuickCreateHost(props: React.ComponentProps<typeof Forms>) {
  const t = useTranslations("ComponentsAppShell");
  const [, setArrivals] = useState(0), closing = useRef(props.onClose), wanted = Boolean(props.create);
  useEffect(() => { closing.current = props.onClose; });
  useIdlePreload(ahead);
  useEffect(() => {
    if (!wanted || arrived) return;
    let live = true;
    load().then((forms) => { arrived = forms; if (live) setArrivals((count) => count + 1); }, () => {
      if (!live) return;
      // Nothing opened: say why, and let the next press try again.
      notify.error(sharedMessage("Errors.couldNotConnectPleaseTryAgain"));
      closing.current();
    });
    return () => { live = false; };
  }, [wanted]);
  if (arrived) { const Ready = arrived; return <Ready {...props} />; }
  if (!wanted) return null;
  return <PhoneSheet open onOpenChange={(open) => { if (!open) props.onClose(); }}>
    <PhoneSheetContent fit title={t("phoneCreate")} closeLabel={t("phoneBack")} data-quick-loading="">
      <div className="flex justify-center py-10"><Spinner /></div>
    </PhoneSheetContent>
  </PhoneSheet>;
}
