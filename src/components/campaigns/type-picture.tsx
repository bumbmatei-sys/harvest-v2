import { useId } from "react";
import { typePictureShapes, typePictureTiles } from "@/components/campaigns/type-picture-shapes";
import type { campaignTypes } from "@/lib/campaigns";
import { cn } from "@/lib/utils";

/**
 * The picture of a project type: its tile on the type cards and the cover of a project without a photo. The whole picture stays in the middle of any
 * frame and its tile colour, on the frame itself, fills the rest. Decorative and still. A <span> root, so it can sit
 * inside a button; ids are unique per use. Size it with `className`.
 */
export function TypePicture({ type, className }: { type: typeof campaignTypes[number]; className?: string }) {
  const id = `tp${useId().replace(/[^\w-]/g, "")}`;
  return <span aria-hidden="true" data-type-picture={type} className={cn("tp block overflow-hidden", className)} style={{ backgroundImage: typePictureTiles[type] }}>
    <svg viewBox="0 0 400 288" preserveAspectRatio="xMidYMid meet" focusable="false" className="block size-full" dangerouslySetInnerHTML={{ __html: typePictureShapes[type].replaceAll("~", id) }} />
  </span>;
}
