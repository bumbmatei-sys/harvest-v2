// Harvest Mobile M17: dictation in the phone composer through the browser's own speech recognition (the Web Speech API). Pure rules, shared by the
// hook and its tests. Nothing is sent by Harvest; where the browser has no speech recognition, the button is not shown.

/** The text area's value while dictating: what was there when dictation started, a space when needed, then everything heard so far. */
export function dictatedText(base: string, heard: string): string {
  const words = heard.trim();
  if (!words) return base;
  return base && !/\s$/.test(base) ? `${base} ${words}` : `${base}${words}`;
}

/** One recognition result as the browser reports it (final or still being heard). */
export type HeardResult = { transcript: string; isFinal: boolean };

/** Everything heard in this session, final parts and the current guess, as one line. */
export function heardText(results: readonly HeardResult[]): string {
  return results.map((result) => result.transcript.trim()).filter(Boolean).join(" ");
}

/** The browser's speech recognition constructor, or null where there is none (most desktop Firefox, some in-app browsers). */
export type RecognitionLike = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};
export type RecognitionConstructor = new () => RecognitionLike;
export function speechRecognition(scope: unknown): RecognitionConstructor | null {
  if (!scope || typeof scope !== "object") return null;
  const value = (scope as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown });
  const found = value.SpeechRecognition ?? value.webkitSpeechRecognition;
  return typeof found === "function" ? found as RecognitionConstructor : null;
}

/** Errors that only mean "nothing was said" or "stopped"; every other one is shown. */
export const quietDictationErrors = new Set(["no-speech", "aborted"]);
/** Set once the one-line privacy note has been shown on this device. */
export const dictationNoteKey = "harvest-dictation-note-seen";
/** Error code when the browser refuses to start listening. */
export const dictationStartFailed = "start-failed";
