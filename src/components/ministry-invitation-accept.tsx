/** Derived from Shadcn UI Kit item dashboard-modal12 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), reuse approved 2026-12-05 (ministry invitation page). Kit code; local changes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleCheckIcon, CircleXIcon, ClockIcon, UsersIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { request } from "@/hooks/use-request";
import { holdInvitationToken, invitationTokenFromHash, takeInvitationToken } from "@/lib/workspace-invitation-token";
import { notify } from "@/lib/toast";
import { ministryHomePath } from "@/lib/ministry-landing";

type Accepted = { tenantId: string; role: string; joined: boolean };
type State = { step: "loading" | "ready" | "notFound" | "expired" | "closed" } | { step: "accepted"; tenantId: string };
const signIn = "/sign-in?next=%2Finvitations%2Faccept";
const storage = () => { try { return window.sessionStorage; } catch { return undefined; } };

/**
 * Accepting an invitation to a ministry, as the kit's confirmation window, which is the whole page here (it cannot be dismissed; full
 * screen on phones). The token is read from the fragment once and the fragment is removed from the address bar. A signed-out visitor
 * is sent through sign-in with the token held in this tab's session storage, which is read and cleared on return. Nothing changes until
 * the person accepts; the server checks that the invitation is for the signed-in account.
 */
export function InvitationAccept({ email }: { email: string | null }) {
  const t = useTranslations("MinistryInvitation");
  const token = useRef<string | null>(null);
  const [state, setState] = useState<State>({ step: "loading" }), [busy, setBusy] = useState(false);
  useEffect(() => {
    // The fragment is cleared right after it is read, so a second run (development strict mode) keeps the token it already has.
    const fromHash = invitationTokenFromHash(window.location.hash);
    if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
    const held = takeInvitationToken(storage());
    token.current ??= fromHash ?? held;
    if (!email) {
      if (token.current) holdInvitationToken(storage(), token.current);
      window.location.replace(signIn);
      return;
    }
    setState({ step: token.current ? "ready" : "notFound" });
    // Another invitation link opened in this tab only changes the fragment, so the page is not loaded again.
    const next = () => {
      const incoming = invitationTokenFromHash(window.location.hash);
      if (window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname);
      if (incoming) { token.current = incoming; setState({ step: "ready" }); }
    };
    window.addEventListener("hashchange", next);
    return () => window.removeEventListener("hashchange", next);
  }, [email]);
  async function accept() {
    if (!token.current) { setState({ step: "notFound" }); return; }
    setBusy(true);
    const result = await request<Accepted>("/api/workspace-invitations/accept", { method: "POST", body: { token: token.current } });
    setBusy(false);
    if (result.ok) { token.current = null; setState({ step: "accepted", tenantId: result.data.tenantId }); return; }
    if (result.status === 401) { holdInvitationToken(storage(), token.current); window.location.replace(signIn); return; }
    if (result.status === 404) { token.current = null; setState({ step: "notFound" }); return; }
    if (result.status === 409 && (result.details?.reason === "expired" || result.details?.reason === "closed")) {
      token.current = null; setState({ step: result.details.reason }); return;
    }
    notify.error(result.error);
  }
  if (state.step === "loading" || !email) return null;
  const { step } = state;
  const Icon = step === "accepted" ? CircleCheckIcon : step === "expired" ? ClockIcon : step === "ready" ? UsersIcon : CircleXIcon;
  const copy = { ready: ["title", "body"], accepted: ["acceptedTitle", "acceptedBody"], notFound: ["notFoundTitle", "notFoundBody"],
    expired: ["expiredTitle", "expiredBody"], closed: ["closedTitle", "closedBody"] } as const;
  const [title, body] = copy[step];

  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        className="max-sm:top-0 max-sm:left-0 max-sm:h-dvh max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:content-center max-sm:rounded-none max-sm:border-0"
      >
        <DialogHeader className="items-center text-center" aria-live="polite">
          <span className="bg-muted mb-2 flex size-10 items-center justify-center rounded-full">
            <Icon
              className={step === "accepted" ? "text-success size-5" : "text-muted-foreground size-5"}
              aria-hidden="true"
            />
          </span>
          <DialogTitle>{t(title)}</DialogTitle>
          <DialogDescription>{t(body)}</DialogDescription>
          <p className="text-muted-foreground text-xs">{t("signedInAs", { email })}</p>
        </DialogHeader>
        {step === "ready" && <DialogFooter>
          <Button className="min-h-11 w-full" disabled={busy} onClick={() => void accept()}>
            {busy && <Spinner decorative size="sm" />}{t("accept")}
          </Button>
        </DialogFooter>}
        {state.step === "accepted" && <DialogFooter>
          <Button asChild className="min-h-11 w-full">
            <Link href={ministryHomePath(state.tenantId)}>{t("open")}</Link>
          </Button>
        </DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
