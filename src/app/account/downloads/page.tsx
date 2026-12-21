import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Library is one list now (R5-2d): Downloads is its second chip. The old address opens that chip. */
export default function MyDownloads() { redirect("/account/resources?show=downloads"); }
