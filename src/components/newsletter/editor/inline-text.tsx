/** Harvest-owned: a text part of the email edited where it stands. Same Tiptap formats as the shared rich-text editor; the editor's one small toolbar drives it. */
"use client";
import { useEffect } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { richTextExtensions } from "@/components/rich-text/rich-text-editor";
import type { RichDoc } from "@/lib/rich-text";

export default function InlineText({ value, onChange, onEditor, label }: { value: RichDoc; onChange: (doc: RichDoc) => void; onEditor: (editor: Editor | null) => void; label: string }) {
  const editor = useEditor({
    immediatelyRender: false, extensions: richTextExtensions(), content: value,
    editorProps: { attributes: { "aria-label": label, role: "textbox", "aria-multiline": "true",
      class: "outline-none [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_a]:underline [&_p]:my-1" } },
    onUpdate: ({ editor: current }) => onChange(current.getJSON() as RichDoc),
  });
  useEffect(() => { onEditor(editor); return () => onEditor(null); }, [editor, onEditor]);
  // Undo and templates change the text from outside: show it, without moving the cursor while the person types.
  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(value)) editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);
  return <EditorContent editor={editor} />;
}
