/** Harvest-owned: a text part of the email edited where it stands. Same Tiptap formats as the shared rich-text editor; the editor's one small toolbar drives it. */
"use client";
import { useEffect, useMemo, useRef } from "react";
import { EditorContent, Extension, useEditor, type Editor } from "@tiptap/react";
import { Plugin, Selection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { richTextExtensions } from "@/components/rich-text/rich-text-editor";
import type { RichDoc } from "@/lib/rich-text";

const tag = /\{\{(firstName|ministryName)\}\}/g;
type TagNames = Record<string, string>;
/** A merge tag reads as a soft pill with its name and is deleted as one. Only what is drawn changes: the stored words keep the tag. */
const mergePills = (names: TagNames) => Extension.create({
  name: "mergePills",
  addProseMirrorPlugins: () => [new Plugin({ props: {
    decorations(state) {
      const found: Decoration[] = [];
      state.doc.descendants((node, position) => { for (const match of (node.isText ? node.text! : "").matchAll(tag)) {
        const from = position + match.index, to = from + match[0].length;
        found.push(Decoration.widget(from, () => { const pill = document.createElement("span"); pill.textContent = names[match[1]]; pill.className = "mx-0.5 rounded-full bg-current/10 px-2 py-0.5 text-[0.85em]"; pill.contentEditable = "false"; pill.dataset.mergePill = match[1]; return pill; }, { side: -1 }),
          Decoration.inline(from, to, { class: "hidden" }));
      } });
      return DecorationSet.create(state.doc, found);
    },
    handleKeyDown(view, event) {
      if ((event.key !== "Backspace" && event.key !== "Delete") || !view.state.selection.empty) return false;
      const { $from } = view.state.selection, text = $from.parent.textContent, at = $from.parentOffset, start = $from.start();
      for (const match of text.matchAll(tag)) {
        const from = match.index, to = from + match[0].length;
        if (event.key === "Backspace" ? at > from && at <= to : at >= from && at < to) { view.dispatch(view.state.tr.delete(start + from, start + to)); return true; }
      }
      return false;
    },
  } })],
});

export type InlineFocusRequest = { where: "start" | "end"; seq: number };

export default function InlineText({
  value,
  names,
  onChange,
  onEditor,
  label,
  onRemoveEmpty,
  onArrowEdge,
  onSlashInsert,
  focusRequest,
  onFocusRequestHandled,
}: {
  value: RichDoc;
  names: TagNames;
  onChange: (doc: RichDoc) => void;
  onEditor: (editor: Editor | null) => void;
  label: string;
  onRemoveEmpty?: () => boolean;
  onArrowEdge?: (direction: -1 | 1) => boolean;
  onSlashInsert?: (paragraphIndex: number) => void;
  focusRequest?: InlineFocusRequest | null;
  onFocusRequestHandled?: (seq: number) => void;
}) {
  const namesKey = `${names.firstName ?? ""}\0${names.ministryName ?? ""}`;
  const extensions = useMemo(() => [...richTextExtensions(), mergePills(names)], // eslint-disable-next-line react-hooks/exhaustive-deps
    [namesKey]);
  const onChangeRef = useRef(onChange);
  const onRemoveEmptyRef = useRef(onRemoveEmpty);
  const onArrowEdgeRef = useRef(onArrowEdge);
  const onSlashInsertRef = useRef(onSlashInsert);
  const onFocusRequestHandledRef = useRef(onFocusRequestHandled);
  const handledFocusSeqRef = useRef(0);
  useEffect(() => {
    onChangeRef.current = onChange;
    onRemoveEmptyRef.current = onRemoveEmpty;
    onArrowEdgeRef.current = onArrowEdge;
    onSlashInsertRef.current = onSlashInsert;
    onFocusRequestHandledRef.current = onFocusRequestHandled;
  }, [onChange, onRemoveEmpty, onArrowEdge, onSlashInsert, onFocusRequestHandled]);
  const lastEmittedRef = useRef<RichDoc | null>(value);
  const editor = useEditor({
    immediatelyRender: false, extensions, content: value,
    editorProps: {
      attributes: { "aria-label": label, role: "textbox", "aria-multiline": "true",
        class: "outline-none [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_a]:underline [&_p]:my-1" },
      handleKeyDown(view, event) {
        if (event.isComposing || view.composing) return false;
        const { selection, doc } = view.state;
        if (!selection.empty || event.metaKey || event.ctrlKey || event.altKey) return false;
        if (event.key === "Backspace" && onRemoveEmptyRef.current) {
          if (doc.childCount === 1 && doc.firstChild?.type.name === "paragraph" && doc.firstChild.content.size === 0) {
            if (onRemoveEmptyRef.current()) {
              event.preventDefault();
              return true;
            }
          }
        }
        if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !event.shiftKey && onArrowEdgeRef.current) {
          const { $from } = selection;
          if (event.key === "ArrowUp") {
            const atStart = Selection.atStart(doc).$from;
            if ($from.sameParent(atStart) && view.endOfTextblock("up") && onArrowEdgeRef.current(-1)) {
              event.preventDefault();
              return true;
            }
          } else {
            const atEnd = Selection.atEnd(doc).$from;
            if ($from.sameParent(atEnd) && view.endOfTextblock("down") && onArrowEdgeRef.current(1)) {
              event.preventDefault();
              return true;
            }
          }
        }
        return false;
      },
      handleTextInput(view, _from, _to, text) {
        if (text !== "/" || view.composing || !onSlashInsertRef.current) return false;
        const { selection } = view.state;
        if (!selection.empty) return false;
        const { $from } = selection;
        if ($from.depth === 1 && $from.parent.type.name === "paragraph" && $from.parent.textContent.length === 0 && $from.parentOffset === 0) {
          const paragraphIndex = $from.index(0);
          queueMicrotask(() => onSlashInsertRef.current?.(paragraphIndex));
        }
        return false;
      },
    },
    onUpdate: ({ editor: current }) => {
      const next = current.getJSON() as RichDoc;
      lastEmittedRef.current = next;
      onChangeRef.current(next);
    },
  });
  useEffect(() => { onEditor(editor); return () => onEditor(null); }, [editor, onEditor]);
  useEffect(() => {
    if (!editor || editor.isDestroyed || !focusRequest) return;
    if (handledFocusSeqRef.current === focusRequest.seq) return;
    handledFocusSeqRef.current = focusRequest.seq;
    onFocusRequestHandledRef.current?.(focusRequest.seq);
    editor.commands.focus(focusRequest.where);
  }, [editor, focusRequest]);
  // Undo and templates change the text from outside: show it, without moving the cursor or composing text while the person types.
  useEffect(() => {
    if (!editor || editor.isDestroyed || value === lastEmittedRef.current) return;
    if (editor.view.composing) return;
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(value)) {
      lastEmittedRef.current = value;
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);
  return <EditorContent editor={editor} />;
}
