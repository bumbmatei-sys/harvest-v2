import { getDb, type Database } from "../db/client";
import { errorResponse } from "./http";
import { throttlePublicRead } from "./public-read-limit";

export async function bibleResponse(request: Request, read: (db: Database, params: Record<string, string>) => Promise<unknown>) {
  try {
    const limited = await throttlePublicRead(request, "bible");
    if (limited) return limited;
    const params = Object.fromEntries(new URL(request.url).searchParams);
    return Response.json(await read(getDb(), params), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
