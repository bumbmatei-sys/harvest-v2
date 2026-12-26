import { useSyncExternalStore } from "react";
import { ownZone } from "@/lib/booking-ui";

const never = () => () => {};
/** The zone of the device. The server and the first draw use `first` (the member's kept zone), so both draw the same text. */
export function useOwnZone(first = "UTC") {
  return useSyncExternalStore(never, ownZone, () => first || "UTC");
}
