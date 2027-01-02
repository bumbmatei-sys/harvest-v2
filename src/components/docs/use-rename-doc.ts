"use client";
/**
 * Renaming a document, the same from the list and from the editor. The rename says which name it started from, so a newer one by somebody else is not
 * written over unseen: it is named in the dialog, and the next Save goes over it knowingly.
 */
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRequest } from "@/hooks/use-request";

export function useRenameDoc(tenantId: string) {
  const request = useRequest(), router = useRouter(), t = useTranslations("Docs");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const was = useRef("");
  const address = (docId: string) => `/api/workspaces/${tenantId}/docs/${docId}`;
  /** The name the document has now: the screen's own may be older, by this person's own typing too. */
  const nameNow = async (docId: string) => { const result = await request<{ doc: { title: string } }>(address(docId), { method: "GET" }); return result.ok ? result.data.doc.title : null; };
  return {
    renaming,
    async open(docId: string, shown: string) {
      const name = await nameNow(docId) ?? shown;
      was.current = name; setRenaming({ id: docId, name });
    },
    close: () => setRenaming(null),
    /** Returns what to say in the dialog, or nothing when it is done. */
    async submit(title: string) {
      if (!renaming) return;
      const result = await request(address(renaming.id), { method: "PATCH", body: { title, was: was.current } });
      if (result.ok) { router.refresh(); return; }
      if (result.status !== 409) return result.error;
      const name = await nameNow(renaming.id);
      router.refresh();
      if (name === null) return result.error;
      was.current = name;
      return t("renamedMeanwhile", { name: name || t("untitled") });
    },
  };
}
