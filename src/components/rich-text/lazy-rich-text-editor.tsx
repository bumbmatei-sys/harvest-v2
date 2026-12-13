"use client";
import dynamic from "next/dynamic";
import { splitOptions } from "@/lib/split-options";
import { useIdlePreload } from "@/hooks/use-idle-preload";
import type { RichTextEditor as Editor } from "./rich-text-editor";

const load = () => import("./rich-text-editor");

/**
 * The rich-text editor (tiptap and ProseMirror, about 400 kB unpacked) as its own chunk: pages where it sits in a window or panel that opens
 * later (the forum's post window, a newsletter text block, a lesson) no longer download it with the page (Phase 8 speed). Same component and
 * props; it renders on the server as before.
 */
export const RichTextEditor = dynamic(() => load().then((module) => module.RichTextEditor), splitOptions) as typeof Editor;

/** Fetches the editor's code once the page is idle, so opening the window that holds it does not wait for the download. */
export function usePreloadRichTextEditor(enabled = true) {
  useIdlePreload(load, enabled);
}
