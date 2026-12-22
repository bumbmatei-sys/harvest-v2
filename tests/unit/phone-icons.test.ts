import { describe, expect, it } from "vitest";
import { ConnectIcon, DiscoverIcon, EventsIcon, HomeIcon } from "@/lib/phone-icons";
import { phoneAppPresentation } from "@/lib/phone-apps";

describe("the phone shell's app icons", () => {
  it("draws Home, Discover (a magnifier), Connect (a chat bubble) and Events from the one icon file", () => {
    expect(phoneAppPresentation("home").icon).toBe(HomeIcon);
    expect(phoneAppPresentation("discover").icon).toBe(DiscoverIcon);
    expect(phoneAppPresentation("connect").icon).toBe(ConnectIcon);
    expect(phoneAppPresentation("events").icon).toBe(EventsIcon);
  });
});
