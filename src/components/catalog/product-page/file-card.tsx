/** Harvest-owned composition (drawing "Product page on the computer"): one file of a product as a card. Before getting it, plain; afterwards inside the button that opens it. */
import { FileText, ImageIcon } from "lucide-react";
import { plainName } from "@/lib/my-resources";
import { cn } from "@/lib/utils";

const tones = ["bg-[var(--hv-tile-blue)]", "bg-[var(--hv-tile-violet)]", "bg-[var(--hv-tile-green)]"];
export const fileKind = (mime: string | null) => mime === "application/pdf" ? "pdf" : mime?.startsWith("image/") ? "image" : "text";

/** A name given in the editor stands as written. Else one file is called by the product's own title, several by their names, read as words. */
export function fileTitle(name: string, title: string, count: number, given?: string | null) {
  if (given) return given;
  const words = plainName(name).replace(/[-_]+/g, " ");
  return count === 1 ? title : words.charAt(0).toLocaleUpperCase() + words.slice(1);
}

export const fileCard = "flex min-h-20 w-full items-center gap-3.5 rounded-[20px] bg-card p-4 text-start shadow-soft";

export function FileFace({ index, mime, name, line }: { index: number; mime: string | null; name: string; line: string }) {
  const Icon = mime?.startsWith("image/") ? ImageIcon : FileText;
  return <>
    <span aria-hidden="true" className={cn("flex size-12 shrink-0 items-center justify-center rounded-[14px] text-[var(--hv-tile-fg)]", tones[index % tones.length])}><Icon className="size-5" /></span>
    <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{name}</span><span className="block text-sm break-words text-muted-foreground" data-card-line="">{line}</span></span>
  </>;
}
