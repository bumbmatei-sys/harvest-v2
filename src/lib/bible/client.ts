"use client";
import { createContext, createElement, useContext, useState } from "react";
import { createFixtureBibleClient } from "./fixture-client";
import type { BibleClient } from "./types";

/**
 * The one place the Bible screens get their data from. Today: the fixture adapter (sample text, personal data on this device). When the server's
 * Bible routes are merged, this returns the server adapter instead and nothing else changes.
 */
export function createBibleClient(owner: string | null): BibleClient {
  return createFixtureBibleClient(undefined, undefined, owner);
}
const BibleClientContext = createContext<BibleClient | null>(null);
/** Provides one client to a Bible screen (tests pass their own). */
export function BibleClientProvider({ owner, client, children }: { /** The signed-in person's id, null for a visitor. */ owner: string | null; client?: BibleClient; children: React.ReactNode }) {
  const [value] = useState(() => client ?? createBibleClient(owner));
  return createElement(BibleClientContext.Provider, { value }, children);
}
export function useBibleClient(): BibleClient {
  const client = useContext(BibleClientContext);
  if (!client) throw new Error("BIBLE_CLIENT_MISSING");
  return client;
}
