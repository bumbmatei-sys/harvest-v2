/** The hosted form and the newsletter sign-up send through this one: the same address, the same proof rules (lib/form-sender). */
"use client";
import { useRef } from "react";
import { createFormSender, type Sendable } from "@/lib/form-sender";
import type { FormAnswers } from "@/lib/crm-forms";

export function useFormSender<M extends Sendable & { newsletter?: { wordingVersion: string } }>(slug: string, load: () => Promise<M | "busy" | "unavailable" | "paused">, onRenewed: (manifest: M) => void, endpoint = `/api/f/${encodeURIComponent(slug)}`) {
  const sender = useRef<{ of: string; send: (answers: unknown) => Promise<void> } | null>(null);
  return (manifest: M, answers: FormAnswers) => {
    // One sender for the page's life at this address; it holds the proof from then on.
    if (sender.current?.of !== slug) sender.current = { of: slug, ...createFormSender<M>({ first: manifest, load, onRenewed, post: (current, given) => {
      const wording = current.newsletter?.wordingVersion;
      return fetch(`${endpoint}/submit`, { method: "POST", headers: { "Content-Type": "application/json", ...(current.opened ? { "x-form-opened": current.opened } : {}) }, body: JSON.stringify({ proof: current.proof, answers: given, ...(wording ? { wording } : {}) }) });
    } }) };
    return sender.current.send(answers);
  };
}
