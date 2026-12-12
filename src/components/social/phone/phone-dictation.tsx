/** Derived from Shadcn UI Kit item prompt-input2 (premium), registry retrieved 2026-12-11, approved 2026-12-03 (Harvest Mobile M7 row 4; re-approved 2026-12-11 for M17): only the mic control, the kit's PromptInputButton from components/ui/prompt-input.tsx (already installed with ai-chat18, identical). Local changes: docs/ui-sources.md. */
"use client";
import { AudioLines, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { PromptInputButton } from "@/components/ui/prompt-input";
import type { Dictation } from "@/hooks/use-dictation";
import { cn } from "@/lib/utils";

/**
 * The composer's dictation button (Eden 14: a rounded square with a waveform at the right of the first line; 44px, the phone tap size, where Eden draws 40px). It uses the
 * phone browser's own speech recognition (`useDictation`, called by the composer) and is not shown where the browser has none. While listening it
 * turns into a stop button and the text fills in as you speak.
 */
export function PhoneDictation({ dictation, className }: { dictation: Dictation; className?: string }) {
  const t = useTranslations("SocialPublish.phone");
  if (!dictation.supported) return null;
  return <div className={className} data-testid="phone-dictation">
    <PromptInputButton variant="ghost" size="icon-sm" aria-pressed={dictation.listening} aria-label={dictation.listening ? t("dictationStop") : t("dictation")} onClick={dictation.toggle}
      className={cn("size-11 rounded-xl", dictation.listening ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "bg-accent-violet-soft text-accent-violet hover:bg-accent-violet-soft/80 hover:text-accent-violet")}>
      {dictation.listening ? <Square aria-hidden="true" className="size-4 fill-current" /> : <AudioLines aria-hidden="true" className="size-5" />}
    </PromptInputButton>
    <span role="status" className="sr-only">{dictation.listening ? t("dictationListening") : ""}</span>
  </div>;
}

/** One full-width line above the toolbar: the privacy note the first time on a device while listening, or why dictation stopped. */
export function PhoneDictationStatus({ dictation }: { dictation: Dictation }) {
  const t = useTranslations("SocialPublish.phone");
  if (dictation.error) return <p role="alert" className="shrink-0 px-4 py-1 text-xs text-destructive">{t(dictation.error === "not-allowed" || dictation.error === "service-not-allowed" ? "dictationBlocked" : "dictationFailed")}</p>;
  if (dictation.note && dictation.listening) return <p className="shrink-0 px-4 py-1 text-xs text-muted-foreground" data-testid="dictation-note">{t("dictationNote")}</p>;
  return null;
}
