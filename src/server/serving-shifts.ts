import "server-only";
import { cache } from "react";
import { getDb } from "../db/client";
import { listPersonalServing } from "./personal-serving";

/**
 * The person's own shifts for this request, read once and shared by the desktop sidebar (is Serving listed) and Home (the next shift), so the two can
 * never disagree. A failed read lists nothing in both.
 */
export const servingShifts = cache(async (userId: string) => listPersonalServing(getDb(), userId).catch(() => []));
