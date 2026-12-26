"use client";
import { useEffect, useRef } from "react";
import { signedInAgain } from "@/lib/session-held";

/** Runs when the person is back after signing in again, so a screen can send what was refused. Always the latest `run`. */
export function useSignedInAgain(run: () => void) {
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    const back = () => latest.current();
    window.addEventListener(signedInAgain, back);
    return () => window.removeEventListener(signedInAgain, back);
  }, []);
}
