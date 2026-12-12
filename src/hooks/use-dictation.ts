"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dictatedText, dictationNoteKey, dictationStartFailed, heardText, quietDictationErrors, speechRecognition, type HeardResult, type RecognitionLike } from "@/lib/social/dictation";

const noop = () => () => {};
/**
 * Dictation through the browser's own speech recognition (Web Speech API). `supported` is false on the server, on the first render and where the browser
 * has none, so the button only appears where it works. While listening, `onText` receives the text area's value: what was there when dictation started
 * plus everything heard so far. `note` is true the first time on this device, for the one-line privacy note.
 */
export function useDictation({ value, onText }: { value: string; onText: (text: string) => void }) {
  const supported = useSyncExternalStore(noop, () => speechRecognition(window) !== null, () => false);
  const [listening, setListening] = useState(false), [error, setError] = useState(""), [note, setNote] = useState(false);
  const recognition = useRef<RecognitionLike | null>(null), latest = useRef({ value, onText });
  useEffect(() => { latest.current = { value, onText }; });
  useEffect(() => () => recognition.current?.abort(), []);

  const stop = useCallback(() => recognition.current?.stop(), []);
  const start = useCallback(() => {
    const Recognition = speechRecognition(window);
    if (!Recognition || recognition.current) return;
    const session = new Recognition(), base = latest.current.value, heard: HeardResult[] = [];
    session.lang = document.documentElement.lang || navigator.language;
    session.continuous = true;
    session.interimResults = true;
    session.onresult = (event) => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        heard[index] = { transcript: result[0]?.transcript ?? "", isFinal: result.isFinal };
      }
      latest.current.onText(dictatedText(base, heardText(heard)));
    };
    session.onerror = (event) => { if (!quietDictationErrors.has(event.error)) setError(event.error); };
    session.onend = () => { recognition.current = null; setListening(false); };
    recognition.current = session;
    setError("");
    // The note shows for the first session on this device only (in a private window, where storage fails, it shows each time).
    let first = true;
    try { first = !localStorage.getItem(dictationNoteKey); localStorage.setItem(dictationNoteKey, "1"); } catch { /* storage unavailable */ }
    setNote(first);
    try { session.start(); setListening(true); } catch { recognition.current = null; setError(dictationStartFailed); }
  }, []);
  return { supported, listening, error, note, start, stop, toggle: listening ? stop : start };
}
export type Dictation = ReturnType<typeof useDictation>;
