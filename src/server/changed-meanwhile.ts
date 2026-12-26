import { message } from "../i18n/messages";
import { threeWay } from "../lib/three-way";
import { AccessError } from "./permissions";

/** The values to store for a save made from `was`; 409 with what is stored now when both sides changed the same field. Call with the row locked. */
export function mergeSave<T extends object>(was: Partial<T> | undefined, mine: T, stored: T): T {
  if (!was) return mine;
  const { value, clashes } = threeWay(was, mine, stored);
  if (clashes.length) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "changed", theirs: JSON.stringify(stored) });
  return value;
}
