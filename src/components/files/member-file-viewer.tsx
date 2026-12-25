/** Harvest-owned: the shared reader for one of the person's course or product files, with "Save offline" at the top. */
"use client";
import { fileBytes, type FileRef } from "@/lib/member-files";
import { FileViewer, type ViewerFile } from "./file-viewer";
import { deviceCopy, SaveOffline, useSavedCopy } from "./saved-copy";

export function MemberFileViewer({ file, onClose }: { file: ViewerFile & FileRef; onClose: () => void }) {
  const state = useSavedCopy(file);
  /** The device copy when there is one, else Harvest's own authorised address. */
  const load = async () => (await deviceCopy(file)) ?? fileBytes(file);
  return <FileViewer open onOpenChange={(open) => { if (!open) onClose(); }} file={file} load={load} action={<SaveOffline state={state} name={file.name} variant="round" />} />;
}
