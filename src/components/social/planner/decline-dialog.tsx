/** Harvest-owned: the reason for declining (the server requires one), in the installed Dialog. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export function DeclineDialog({ open, onOpenChange, onDecline }: { open: boolean; onOpenChange: (open: boolean) => void; onDecline: (note: string) => Promise<void> }) {
  const t = useTranslations("SocialPublish.planner");
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !note.trim()) return;
    setBusy(true); setError("");
    try { await onDecline(note.trim()); setNote(""); onOpenChange(false); }
    catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : t("failed")); }
    finally { setBusy(false); }
  }
  return <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}><DialogContent className="max-w-sm">
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader><DialogTitle>{t("declineTitle")}</DialogTitle><DialogDescription className="sr-only">{t("declineTitle")}</DialogDescription></DialogHeader>
      <label className="block space-y-1 text-sm font-medium">{t("declineNote")}<Textarea value={note} maxLength={500} required onChange={(event) => setNote(event.target.value)} className="min-h-24" /></label>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <DialogFooter className="gap-2 sm:gap-2"><Button type="button" variant="outline" size="responsive" onClick={() => onOpenChange(false)}>{t("keep")}</Button>
        <Button type="submit" size="responsive" aria-disabled={busy || !note.trim() || undefined}>{t("decline")}</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>;
}
