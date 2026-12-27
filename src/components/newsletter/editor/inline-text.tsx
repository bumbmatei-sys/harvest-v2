/** Harvest-owned: a text part of the email edited where it stands. Same Tiptap formats as the shared rich-text editor; the editor's one small toolbar drives it. */
"use client";
import { useEffect, useMemo, useRef } from "react";
import { EditorContent, Extension, useEditor, type Editor } from "@tiptap/react";
import { Plugin } from "@tiptap/pm/state";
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

export default function InlineText({ value, names, onChange, onEditor, label }: { value: RichDoc; names: TagNames; onChange: (doc: RichDoc) => void; onEditor: (editor: Editor | null) => void; label: string }) {
  const namesKey = `${names.firstName ?? ""}\0${names.ministryName ?? ""}`;
  const extensions = useMemo(() => [...richTextExtensions(), mergePills(names)], // eslint-disable-next-line react-hooks/exhaustive-deps
    [namesKey]);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);
  const lastEmittedRef = useRef<RichDoc | null>(value);
  const editor = useEditor({
    immediatelyRender: false, extensions, content: value,
    editorProps: { attributes: { "aria-label": label, role: "textbox", "aria-multiline": "true",
      class: "outline-none [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_a]:underline [&_p]:my-1" } },
    onUpdate: ({ editor: current }) => {
      const next = current.getJSON() as RichDoc;
      lastEmittedRef.current = next;
      onChangeRef.current(next);
    },
  });
  useEffect(() => { onEditor(editor); return () => onEditor(null); }, [editor, onEditor]);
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
